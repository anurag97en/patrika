import Parser from 'rss-parser';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { SOURCES } from './sources.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const parser = new Parser({ timeout: 20000, headers: { 'User-Agent': UA } });

/** List candidate items from every feed published on/after `since` (Date). */
export async function listCandidates(since, log = console.log) {
  const out = [];
  for (const [code, src] of Object.entries(SOURCES)) {
    for (const feed of src.feeds) {
      try {
        const f = await parser.parseURL(feed.url);
        for (const it of f.items || []) {
          const when = new Date(it.isoDate || it.pubDate || Date.now());
          if (since && when < since) continue;
          if (!it.link || src.skip.some((re) => re.test(it.link) || re.test(it.title || ''))) continue;
          out.push({ source: code, url: it.link.trim(), title: (it.title || '').trim(), typeHint: feed.type, published: when, author: it.creator || it.author || null, image: it.enclosure?.url || null });
        }
        log(`  feed ok  ${code} ${feed.url} (${f.items?.length || 0})`);
      } catch (e) {
        log(`  feed ERR ${code} ${feed.url}: ${e.message}`);
      }
    }
  }
  // de-duplicate by URL
  const seen = new Set();
  return out.filter((c) => (seen.has(c.url) ? false : seen.add(c.url)));
}

/** Download a page and extract readable paragraphs. */
export async function extractArticle(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const vc = new VirtualConsole(); // silence CSS parse noise
  const dom = new JSDOM(html, { url, virtualConsole: vc });
  const doc = dom.window.document;
  const meta = (n) => doc.querySelector(`meta[name="${n}"],meta[property="${n}"]`)?.getAttribute('content') || null;
  const art = new Readability(doc).parse();
  if (!art) throw new Error('readability failed');
  const frag = new JSDOM(art.content).window.document;
  let paras = [...frag.querySelectorAll('p, h2, h3, li')]
    .map((p) => p.textContent.replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 40 && !/^(also read|read more|subscribe|click here|published|updated)/i.test(t));
  paras = paras.filter((p, i) => paras.indexOf(p) === i);
  return {
    title: (meta('og:title') || art.title || '').trim() || null,
    paragraphs: paras,
    author: art.byline || meta('author') || meta('article:author'),
    image: meta('og:image'),
    description: meta('description') || meta('og:description'),
  };
}
