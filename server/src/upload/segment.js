// Splits a newspaper page layout into articles.
// Input: text items with position and font size (from a PDF text layer).
// Idea: find the body font size and the column gutters, call bigger lines headlines,
// then give every body line to the nearest headline above it whose columns cover it.

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function bodySize(pages) {
  const w = {};
  for (const p of pages) for (const it of p.items) { const k = Math.round(it.size * 2) / 2; w[k] = (w[k] || 0) + it.str.length; }
  return Number(Object.entries(w).sort((a, b) => b[1] - a[1])[0]?.[0] || 10);
}

function columns(page, body) {
  // coverage of the page width by body-sized text only (headlines may bridge gutters)
  const W = Math.ceil(page.width);
  const cov = new Uint16Array(W + 1);
  for (const it of page.items) {
    if (Math.abs(it.size - body) > body * 0.15) continue;
    for (let x = Math.max(0, Math.floor(it.x)); x < Math.min(W, Math.ceil(it.x + it.w)); x++) cov[x]++;
  }
  const max = Math.max(1, ...cov);
  const runs = []; let start = -1;
  for (let x = 0; x <= W; x++) {
    const on = cov[x] > max * 0.02;
    if (on && start < 0) start = x;
    if ((!on || x === W) && start >= 0) { runs.push([start, x]); start = -1; }
  }
  // merge runs separated by gaps smaller than a gutter
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && r[0] - last[1] < body * 0.9) last[1] = r[1]; else merged.push([...r]);
  }
  return merged.filter((r) => r[1] - r[0] > body * 4);
}

const colOf = (cols, x) => {
  let best = 0, d = Infinity;
  cols.forEach(([a, b], i) => { const dd = x < a ? a - x : x > b ? x - b : 0; if (dd < d) { d = dd; best = i; } });
  return best;
};

// Text that is not part of any report: watermark ids, control characters.
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
// eslint-disable-next-line no-control-regex
const clean = (t) => t.replace(UUID, ' ').replace(/[\u0000-\u001f\u007f�]/g, '').replace(/\s+/g, ' ').trim();

function buildLines(page, cols, body) {
  const items = page.items.map((it) => ({ ...it, col: colOf(cols, it.x + 1), big: it.size >= body * 1.3 }));
  items.sort((a, b) => Math.round(b.y) - Math.round(a.y) || a.x - b.x);
  const lines = [];
  // Pieces of text join one line only when they sit next to each other. Two columns side by side
  // share a baseline but have a gutter between them, so they stay two lines even when the column
  // finder missed that gutter (otherwise the columns come out woven together, line by line).
  const near = (l, it) => Math.max(it.x - l.x1, l.x0 - (it.x + it.w)) < it.size * (it.big ? 1 : 0.9);
  for (const it of items) {
    const ln = lines.find((l) => l.big === it.big && Math.abs(l.y - it.y) < Math.max(l.size, it.size) * 0.45 && near(l, it) &&
      (it.big ? Math.abs(l.size - it.size) < it.size * 0.15 : l.col === it.col));
    if (ln) { ln.items.push(it); ln.x0 = Math.min(ln.x0, it.x); ln.x1 = Math.max(ln.x1, it.x + it.w); ln.size = Math.max(ln.size, it.size); }
    else lines.push({ y: it.y, col: it.col, big: it.big, size: it.size, x0: it.x, x1: it.x + it.w, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    let t = '';
    l.items.forEach((it, i) => {
      const prev = l.items[i - 1];
      t += prev && it.x - (prev.x + prev.w) > it.size * 0.12 && !t.endsWith(' ') ? ' ' + it.str : it.str;
    });
    l.text = clean(t);
    // the columns a line really spans (a headline may stop short of a gutter)
    const over = cols.map(([a, b], i) => [i, Math.min(b, l.x1) - Math.max(a, l.x0)]).filter(([, o]) => o > l.size * 0.5).map(([i]) => i);
    l.colStart = over.length ? over[0] : l.col;
    l.colEnd = over.length ? over[over.length - 1] : l.col;
  }
  return lines.filter((l) => l.text);
}

const isByline = (t) => /^by\s+[A-Z]/i.test(t) || /^[A-Z][A-Za-z.' ]{2,40},\s*[A-Z][A-Za-z .]{2,30}$/.test(t) || /^(staff|special) (reporter|correspondent)/i.test(t);

/** pages: [{n, width, height, items:[{str,x,y,w,size}]}] → [{title, author, dateline, page, paragraphs}] */
export function segmentPages(pages) {
  const body = bodySize(pages);
  const out = [];
  let carry = null; // article still open at the end of the previous page
  for (const page of pages) {
    const cols = columns(page, body);
    if (!cols.length) continue;
    let lines = buildLines(page, cols, body);
    // drop running heads/feet: small lines in the top/bottom 3.5% of the page
    lines = lines.filter((l) => !((l.y > page.height * 0.965 || l.y < page.height * 0.035) && l.size <= body * 1.1));

    // headlines: clearly bigger than body text; join stacked headline lines
    const heads = [];
    // a headline has at least one real word: big icon glyphs, folio numbers and puzzle grids are not headlines
    for (const l of lines.filter((x) => x.size >= body * 1.3 && /\p{L}{3,}/u.test(x.text)).sort((a, b) => b.y - a.y)) {
      const h = heads.find((h) => h.yBottom - l.y < l.size * 1.8 && h.yBottom > l.y && !(l.colEnd < h.colStart || l.colStart > h.colEnd) && Math.abs(h.size - l.size) < h.size * 0.35 &&
        Math.min(h.x1, l.x1) - Math.max(h.x0, l.x0) > 0);
      if (h) { h.text += ' ' + l.text; h.yBottom = l.y; h.colStart = Math.min(h.colStart, l.colStart); h.colEnd = Math.max(h.colEnd, l.colEnd); h.x0 = Math.min(h.x0, l.x0); h.x1 = Math.max(h.x1, l.x1); }
      else heads.push({ text: l.text, y: l.y, yBottom: l.y, size: l.size, colStart: l.colStart, colEnd: l.colEnd, x0: l.x0, x1: l.x1, lines: [], decks: [] });
    }
    // a deck (a sentence in much smaller type right under a headline) belongs to that headline's report;
    // a second story's headline is closer in size or further down
    for (const h of heads) {
      if (h.text.split(/\s+/).length < 8) continue;
      const p = heads.find((p) => p !== h && !p.deckOf && p.yBottom > h.y && p.yBottom - h.y < p.size * 1.1 && h.size < p.size * 0.62 &&
        Math.min(p.x1, h.x1) - Math.max(p.x0, h.x0) > (h.x1 - h.x0) * 0.5);
      if (p) { h.deckOf = p; p.decks.push(h.text); }
    }
    if (typeof process !== 'undefined' && process.env?.SEG_DEBUG) console.log('PAGE', page.n, 'body', body, cols, heads.map((h) => `${h.text.slice(0, 34)} | cols ${h.colStart}-${h.colEnd} x ${Math.round(h.x0)}-${Math.round(h.x1)} y ${Math.round(h.y)}..${Math.round(h.yBottom)} size ${h.size}${h.deckOf ? ' DECK OF ' + h.deckOf.text.slice(0, 20) : ''}`));
    const bodyLines = lines.filter((l) => l.size < body * 1.3);
    const orphans = [];
    for (const l of bodyLines) {
      // the nearest headline above, preferring one that sits over the line: two stories side by side inside one
      // page column each keep their own text
      let best = null, score = Infinity;
      for (const h of heads) {
        if (l.col < h.colStart || l.col > h.colEnd) continue;
        const d = h.yBottom - l.y;
        if (d <= 0) continue;
        const s = d + (Math.min(h.x1, l.x1) - Math.max(h.x0, l.x0) > 0 ? 0 : page.height * 0.25);
        if (s < score) { score = s; best = h; }
      }
      const to = best?.deckOf || best;
      (to ? to.lines : orphans).push(l);
    }
    // text at the top of a page with no headline above it continues the last article
    if (orphans.length) {
      if (carry) carry.lines.push(...orphans.map((l) => ({ ...l, carried: true })));
      else heads.unshift({ text: `Untitled, page ${page.n}`, y: page.height, yBottom: page.height, size: body, colStart: 0, colEnd: cols.length - 1, x0: 0, x1: page.width, lines: orphans, decks: [], untitled: true });
    }
    const pageArts = heads.filter((h) => h.lines.length && !h.deckOf).map((h) => ({ ...h, page: page.n, cols }));
    out.push(...pageArts);
    carry = pageArts.sort((a, b) => b.colEnd - a.colEnd || a.y - b.y)[0] || carry;
  }

  return out.map((a) => {
    // read the report's own columns left to right, each top to bottom; text carried over from the previous page goes last
    const ls = [...flow(a.lines.filter((l) => !l.carried)), ...flow(a.lines.filter((l) => l.carried))];
    const paras = [];
    let cur = '', author = null, dateline = null;
    ls.forEach((l, i) => {
      if (i < 3 && !author && isByline(l.text)) {
        const [n, place] = l.text.replace(/^by\s+/i, '').split(/,\s*/);
        author = n.trim(); dateline = place?.trim() || null; return;
      }
      if (DATE_ONLY.test(l.text)) return;
      const prev = ls[i - 1], g = l.group;
      // measured against this column's own edges and line spacing, not the page grid
      const indent = l.x0 - g.left > l.size * 0.6 && l.x0 - g.left < (g.right - g.left) * 0.5;
      const gap = prev && prev.group === g && g.step && prev.y - l.y > g.step * 1.5;
      const prevShort = prev && prev.x1 < prev.group.right - l.size * 2 && /[.!?”"’:)]$/.test(prev.text);
      if (cur && (indent || gap || prevShort)) { paras.push(cur); cur = ''; }
      if (cur.endsWith('-') && /^[a-z]/.test(l.text)) cur = cur.slice(0, -1) + l.text;
      else cur = cur ? cur + ' ' + l.text : l.text;
    });
    if (cur) paras.push(cur);
    const paragraphs = [...(a.decks || []), ...paras].map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
    return { title: a.text.replace(/\s+/g, ' ').trim(), author, dateline, page: a.page, paragraphs, words, untitled: !!a.untitled };
  });
}

const DATE_ONLY = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday),?\s+\w+\s+\d{1,2},?\s+\d{4}$/i;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

/**
 * Order one report's lines for reading. Lines are grouped into the columns the report itself uses (lines in one
 * column overlap; lines in neighbouring columns do not), so a report set in two narrow columns inside one wide
 * page column reads column by column. Each line gets `group` with that column's left and right edges and line step.
 */
function flow(lines) {
  if (!lines.length) return [];
  const medW = median(lines.map((l) => l.x1 - l.x0));
  const groups = [];
  const overlap = (g, l) => (Math.min(g.x1, l.x1) - Math.max(g.x0, l.x0)) / Math.max(1, Math.min(g.x1 - g.x0, l.x1 - l.x0));
  const best = (l) => groups.reduce((b, g) => { const o = overlap(g, l); return o > 0.5 && o > (b?.o ?? 0) ? { g, o } : b; }, null)?.g;
  // ordinary lines make the columns; unusually wide lines (an intro across two columns) join the one they cover most
  const normal = lines.filter((l) => l.x1 - l.x0 <= medW * 1.4).sort((p, q) => p.x0 - q.x0);
  for (const l of normal) {
    const g = best(l);
    if (g) { g.lines.push(l); g.x0 = Math.min(g.x0, l.x0); g.x1 = Math.max(g.x1, l.x1); } else groups.push({ x0: l.x0, x1: l.x1, lines: [l] });
  }
  for (const l of lines.filter((x) => !normal.includes(x))) {
    const g = best(l) || groups.reduce((b, x) => (!b || overlap(x, l) > overlap(b, l) ? x : b), null);
    if (g) g.lines.push(l); else groups.push({ x0: l.x0, x1: l.x1, lines: [l] });
  }
  // left to right; a column stacked under another (they partly overlap) is read after the one above it
  const top = (g) => Math.max(...g.lines.map((l) => l.y));
  groups.sort((p, q) => (Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 0.3 * Math.min(p.x1 - p.x0, q.x1 - q.x0) ? top(q) - top(p) : p.x0 - q.x0));
  const out = [];
  for (const g of groups) {
    g.lines.sort((p, q) => q.y - p.y);
    const steps = g.lines.slice(1).map((l, i) => g.lines[i].y - l.y).filter((d) => d > 0 && d < l0size(g) * 3);
    g.left = pct(g.lines.map((l) => l.x0), 0.25);
    g.right = pct(g.lines.map((l) => l.x1), 0.75);
    g.step = steps.length ? median(steps) : 0;
    for (const l of g.lines) { l.group = g; out.push(l); }
  }
  return out;
}
const l0size = (g) => median(g.lines.map((l) => l.size)) || 10;

/** Plain text (from a .txt, OCR, or a pasted page): headlines are short lines without a full stop. */
export function segmentText(raw, page = null) {
  const lines = raw.replace(/\r/g, '').split('\n');
  const arts = []; let cur = null; let para = '';
  const flush = () => { if (para.trim() && cur) cur.paragraphs.push(para.trim()); para = ''; };
  const isHead = (l, i) => {
    const t = l.trim();
    if (/^#{1,3}\s/.test(t)) return true;
    if (isByline(t)) return false;
    if (t.length < 12 || t.length > 140 || /[.,;:]$/.test(t)) return false;
    const next = (lines[i + 1] || '').trim();
    const prev = (lines[i - 1] || '').trim();
    const words = t.split(/\s+/);
    const capsShare = words.filter((w) => /^[A-Z0-9‘'“"]/.test(w)).length / words.length;
    return (!prev || !next) && (capsShare > 0.6 || t === t.toUpperCase()) && words.length >= 3;
  };
  lines.forEach((l, i) => {
    const t = l.trim();
    if (isHead(l, i)) { flush(); cur = { title: t.replace(/^#+\s*/, ''), author: null, dateline: null, page, paragraphs: [] }; arts.push(cur); return; }
    if (!cur) { cur = { title: `Untitled${page ? `, page ${page}` : ''}`, author: null, dateline: null, page, paragraphs: [], untitled: true }; arts.push(cur); }
    if (!t) { flush(); return; }
    if (!cur.paragraphs.length && !para && !cur.author && isByline(t)) { const [n, place] = t.replace(/^by\s+/i, '').split(/,\s*/); cur.author = n; cur.dateline = place || null; return; }
    para = para.endsWith('-') && /^[a-z]/.test(t) ? para.slice(0, -1) + t : para ? para + ' ' + t : t;
  });
  flush();
  return arts.filter((a) => a.paragraphs.length).map((a) => ({ ...a, words: a.paragraphs.join(' ').split(/\s+/).length }));
}

export { median };
