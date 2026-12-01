// Reads a newspaper in the browser, so big PDFs never have to travel to the server.
//   PDF with a text layer  -> split into reports here (same splitter as the server)
//   scan / photo, AI on    -> pages are prepared here (one page each, small) and sent to the server's AI reader
//   scan / photo, AI off   -> OCR here with Tesseract (the English model downloads on first use)
//   .txt / .html           -> split here
import { segmentPages, segmentText } from '@shared/segment.js';

const IMG = /\.(png|jpe?g|webp|gif)$/i;
const MAX_SEND = 3.4 * 1024 * 1024; // raw bytes per request (base64 adds a third; Netlify takes 6 MB)

let pdfjsP = null;
async function pdfjs() {
  pdfjsP ||= (async () => {
    const lib = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  })();
  return pdfjsP;
}

const b64 = (buf) => {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const canvasBlob = (canvas, q = 0.82) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));

/** Shrink a photo to at most `max` px on its long side, as JPEG, until it fits one request. */
export async function compressImage(file, max = 2200) {
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, max / Math.max(bmp.width, bmp.height)), q = 0.82, blob;
  for (let i = 0; i < 5; i++) {
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    blob = await canvasBlob(c, q);
    if (blob.size <= MAX_SEND) break;
    scale *= 0.8; q = Math.max(0.6, q - 0.07);
  }
  return blob;
}

async function pdfTextPages(doc) {
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = tc.items.filter((it) => it.str && it.str.trim()).map((it) => {
      const [a, b, c, d, x, y] = it.transform;
      const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height;
      return { str: it.str, x, y, w: it.width, size: Math.round(size * 10) / 10 };
    });
    pages.push({ n, width: vp.width, height: vp.height, items });
  }
  return pages;
}

async function renderPage(doc, n, scale = 2) {
  const pg = await doc.getPage(n);
  const vp = pg.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = vp.width; c.height = vp.height;
  await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return c;
}

let ocrWorker = null;
async function ocr(image, progress) {
  if (!ocrWorker) {
    progress('Loading the OCR reader (first time only)');
    const { createWorker } = await import('tesseract.js');
    ocrWorker = await createWorker('eng');
  }
  const { data } = await ocrWorker.recognize(image);
  return data.text;
}

function htmlArticles(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const clean = (t) => t.replace(/\s+/g, ' ').trim();
  const heads = [...d.querySelectorAll('h1, h2')];
  if (heads.length >= 2) {
    return heads.map((h) => {
      const paras = [];
      let el = h.nextElementSibling;
      while (el && !/^H[12]$/.test(el.tagName)) {
        if (el.tagName === 'P') paras.push(el.textContent); else el.querySelectorAll?.('p').forEach((p) => paras.push(p.textContent));
        el = el.nextElementSibling;
      }
      return { title: clean(h.textContent), paragraphs: paras.map(clean).filter((p) => p.length > 20) };
    }).filter((a) => a.paragraphs.length);
  }
  const paras = [...d.querySelectorAll('article p, main p, p')].map((p) => clean(p.textContent)).filter((p) => p.length > 40);
  return paras.length ? [{ title: clean(d.querySelector('h1')?.textContent || d.title || 'Untitled page'), paragraphs: [...new Set(paras)] }] : [];
}

/**
 * @param {File[]} files
 * @param {{ method: 'auto'|'ai'|'text', aiVision: boolean, progress: (msg: string) => void }} opts
 * @returns {Promise<{ articles: object[], send: {name, mime, blob}[], pages: number, method: string }>}
 *   articles: pieces read here; send: pages for the server's AI reader
 */
export async function readInBrowser(files, { method = 'auto', aiVision = false, progress = () => {} }) {
  const articles = [], send = [];
  let pages = 0, used = new Set();
  const useAi = method !== 'text' && aiVision;
  for (const [fi, f] of files.entries()) {
    const tag = files.length > 1 ? `File ${fi + 1} of ${files.length}: ` : '';
    const name = f.name.toLowerCase();
    if (name.endsWith('.pdf')) {
      progress(`${tag}Opening the PDF`);
      const lib = await pdfjs();
      const data = new Uint8Array(await f.arrayBuffer());
      const doc = await lib.getDocument({ data: data.slice(), verbosity: 0 }).promise;
      pages += doc.numPages;
      progress(`${tag}Reading ${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`);
      const text = await pdfTextPages(doc);
      const chars = text.reduce((n, p) => n + p.items.reduce((m, i) => m + i.str.length, 0), 0);
      const scanned = chars / Math.max(1, doc.numPages) < 300;
      if (!scanned && method !== 'ai') { articles.push(...segmentPages(text)); used.add('pdf-text'); continue; }
      if (scanned && method === 'text') throw new Error(`${f.name} is a scan with no text in it. Choose “Automatic” so it can be read.`);
      if (useAi) {
        const { PDFDocument } = await import('pdf-lib');
        const src = await PDFDocument.load(data, { ignoreEncryption: true });
        for (let i = 0; i < src.getPageCount(); i++) {
          progress(`${tag}Preparing page ${i + 1} of ${src.getPageCount()}`);
          const one = await PDFDocument.create();
          const [pg] = await one.copyPages(src, [i]);
          one.addPage(pg);
          const bytes = await one.save();
          if (bytes.length <= MAX_SEND) send.push({ name: `${f.name.replace(/\.pdf$/i, '')}-p${i + 1}.pdf`, mime: 'application/pdf', blob: new Blob([bytes]) });
          else send.push({ name: `${f.name.replace(/\.pdf$/i, '')}-p${i + 1}.jpg`, mime: 'image/jpeg', blob: await compressImage(await canvasBlob(await renderPage(doc, i + 1, 2), 0.85)) });
        }
        used.add('ai-vision');
      } else {
        for (let n = 1; n <= doc.numPages; n++) {
          progress(`${tag}OCR on page ${n} of ${doc.numPages}`);
          articles.push(...segmentText(await ocr(await renderPage(doc, n, 2.2), progress), n));
        }
        used.add('ocr');
      }
    } else if (IMG.test(name)) {
      pages += 1;
      if (useAi) { progress(`${tag}Preparing the photo`); send.push({ name: f.name.replace(/\.\w+$/, '.jpg'), mime: 'image/jpeg', blob: await compressImage(f) }); used.add('ai-vision'); }
      else if (method === 'text') throw new Error('Photos have no text layer. Choose “Automatic” so they can be read.');
      else { progress(`${tag}OCR on the photo`); articles.push(...segmentText(await ocr(f, progress), files.length > 1 ? fi + 1 : 1)); used.add('ocr'); }
    } else if (/\.html?$/.test(name)) { pages += 1; articles.push(...htmlArticles(await f.text())); used.add('html'); }
    else if (/\.(txt|md)$/.test(name)) { pages += 1; articles.push(...segmentText(await f.text())); used.add('text'); }
    else throw new Error(`${f.name}: upload a PDF, a photo of a page (JPG, PNG, WebP), a .txt or an .html file.`);
  }
  return { articles, send, pages, method: [...used].join('+') || 'browser' };
}

/** OCR stored photos (from Telegram) that the server could not read. */
export async function ocrBlobs(list, progress = () => {}) {
  const out = [];
  for (const [i, x] of list.entries()) {
    progress(`OCR on page ${i + 1} of ${list.length}`);
    out.push(...segmentText(await ocr(x.blob, progress), list.length > 1 ? i + 1 : 1));
  }
  return out;
}

export const toBase64 = async (blob) => b64(await blob.arrayBuffer());
