// Reads an uploaded newspaper file and returns candidate articles for review.
import path from 'node:path';
import { segmentPages, segmentText } from './segment.js';
import { llmVisionAvailable, aiReadPage } from './vision.js';

const IMG = /\.(png|jpe?g|webp|gif)$/i;

async function pdfPages(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buf);
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = tc.items
      .filter((it) => it.str && it.str.trim())
      .map((it) => {
        const [a, b, c, d, x, y] = it.transform;
        const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height;
        return { str: it.str, x, y, w: it.width, size: Math.round(size * 10) / 10 };
      });
    pages.push({ n, width: vp.width, height: vp.height, items });
  }
  return pages;
}

async function htmlArticles(html) {
  const { JSDOM, VirtualConsole } = await import('jsdom');
  const { Readability } = await import('@mozilla/readability');
  const dom = new JSDOM(html, { virtualConsole: new VirtualConsole() });
  const d = dom.window.document;
  const heads = [...d.querySelectorAll('h1, h2')];
  if (heads.length >= 2) {
    return heads.map((h) => {
      const paras = [];
      let el = h.nextElementSibling;
      while (el && !/^H[12]$/.test(el.tagName)) {
        el.querySelectorAll?.('p').forEach((p) => paras.push(p.textContent));
        if (el.tagName === 'P') paras.push(el.textContent);
        el = el.nextElementSibling;
      }
      return { title: h.textContent.trim(), paragraphs: paras.map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 20) };
    }).filter((a) => a.paragraphs.length);
  }
  const art = new Readability(d).parse();
  if (!art) return [];
  const f = new JSDOM(art.content).window.document;
  return [{ title: art.title, author: art.byline, paragraphs: [...f.querySelectorAll('p')].map((p) => p.textContent.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 20) }];
}

/** Thrown when a photo needs OCR and no AI key is set: the browser reads it instead. */
export class NeedsOcr extends Error { constructor() { super('This photo needs reading in your browser.'); this.code = 'NEEDS_OCR'; } }

/**
 * @param {Buffer} data  file contents
 * @param {string} name  original filename
 * @param {'auto'|'ai'|'text'} method  auto = text layer first, AI for scans/photos if a key is set, OCR otherwise
 * @param {(msg:string)=>void} progress
 */
export async function parseUpload(data, name, method = 'auto', progress = () => {}) {
  const ext = path.extname(name).toLowerCase();

  if (ext === '.pdf') {
    progress('Reading the PDF');
    const pages = await pdfPages(data);
    const chars = pages.reduce((n, p) => n + p.items.reduce((m, i) => m + i.str.length, 0), 0);
    const scanned = chars / Math.max(1, pages.length) < 300;
    if (method === 'ai' || (scanned && method !== 'text')) {
      if (!llmVisionAvailable()) {
        if (scanned) throw new Error('This PDF is a scan with no text layer. Add an AI key so it can be read, or upload it from the Upload page, which reads scans in your browser.');
      } else {
        const { PDFDocument } = await import('pdf-lib');
        const src = await PDFDocument.load(data);
        const out = [];
        for (let i = 0; i < src.getPageCount(); i++) {
          progress(`AI is reading page ${i + 1} of ${src.getPageCount()}`);
          const one = await PDFDocument.create();
          const [pg] = await one.copyPages(src, [i]);
          one.addPage(pg);
          const b64 = Buffer.from(await one.save()).toString('base64');
          out.push(...(await aiReadPage({ kind: 'pdf', b64 }, i + 1)));
        }
        return { method: 'ai-vision', pages: pages.length, articles: out };
      }
    }
    progress(`Splitting ${pages.length} page${pages.length > 1 ? 's' : ''} into reports`);
    return { method: 'pdf-text', pages: pages.length, articles: segmentPages(pages) };
  }

  if (IMG.test(ext)) {
    if (method !== 'text' && llmVisionAvailable()) {
      progress('AI is reading the page');
      const mime = { '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[ext] || 'image/jpeg';
      return { method: 'ai-vision', pages: 1, articles: await aiReadPage({ kind: 'image', b64: data.toString('base64'), mime }, 1) };
    }
    throw new NeedsOcr();
  }

  if (ext === '.html' || ext === '.htm') { progress('Reading the page'); return { method: 'html', pages: 1, articles: await htmlArticles(data.toString('utf8')) }; }
  if (ext === '.txt' || ext === '.md') { progress('Reading the text'); return { method: 'text', pages: 1, articles: segmentText(data.toString('utf8')) }; }
  throw new Error('Upload a PDF, a photo of a page (JPG, PNG, WebP), a .txt or an .html file.');
}
