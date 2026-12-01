// Renders report paragraphs with the desk's green-ink marks, the reader's blue-pen marks,
// find matches, and per-sentence click targets for the pen. Marked paragraphs are side-lined
// in the margin, the way officers side-line a passage on a file.
const SENT_RE = /[^.!?]+(?:[.!?]+["’”)]?\s*|$)/g;

function sentenceRanges(p) {
  const out = []; let m;
  SENT_RE.lastIndex = 0;
  while ((m = SENT_RE.exec(p)) && m[0]) { out.push([m.index, m.index + m[0].length]); if (SENT_RE.lastIndex >= p.length) break; }
  return out.length ? out : [[0, p.length]];
}

function findAll(p, needle) {
  const out = [];
  if (!needle) return out;
  const hay = p.toLowerCase(), n = needle.toLowerCase();
  let i = hay.indexOf(n);
  while (i >= 0) { out.push([i, i + n.length]); i = hay.indexOf(n, i + n.length); }
  return out;
}

export function paragraphRanges(p, pi, marks, highlights, find) {
  const r = [];
  for (const m of marks) for (const [s, e] of findAll(p, m).slice(0, 1)) r.push({ s, e, cls: 'mk' });
  for (const h of highlights) {
    if (h.para != null && h.para !== pi) continue;
    for (const [s, e] of findAll(p, h.text).slice(0, 1)) r.push({ s, e, cls: 'hl', id: h.id, purpose: h.purpose });
  }
  find.matches.forEach((m, idx) => { if (m.p === pi) r.push({ s: m.s, e: m.e, cls: idx === find.cur ? 'fd cur' : 'fd', fid: idx }); });
  return r;
}

export default function Body({ paragraphs, marks, highlights, find, hlMode, onSentence, activePara, fontScale }) {
  return (
    <div className={`report-body ${hlMode ? 'hl-mode' : ''}`} style={{ fontSize: `${(fontScale / 100) * 1.12}rem` }}>
      {paragraphs.map((p, pi) => {
        const ranges = paragraphRanges(p, pi, marks, highlights, find);
        const sents = sentenceRanges(p);
        const cuts = new Set([0, p.length]);
        for (const x of ranges) { cuts.add(x.s); cuts.add(x.e); }
        for (const [s, e] of sents) { cuts.add(s); cuts.add(e); }
        const pts = [...cuts].sort((a, b) => a - b);
        const cls = [activePara === pi && 'speaking', ranges.some((x) => x.cls === 'mk') && 'has-mk', ranges.some((x) => x.cls === 'hl') && 'has-hl'].filter(Boolean).join(' ');
        return (
          <p key={pi} data-p={pi} className={cls || undefined}>
            {sents.map(([ss, se], si) => (
              <span key={si} className="sent" data-p={pi} onClick={hlMode ? () => onSentence(pi, p.slice(ss, se).trim()) : undefined}>
                {pts.filter((x) => x >= ss && x < se).map((a, k, arr) => {
                  const b = arr[k + 1] ?? se;
                  const on = ranges.filter((x) => x.s <= a && x.e >= b);
                  const c = on.map((x) => x.cls).join(' ');
                  const fid = on.find((x) => x.fid != null)?.fid;
                  const t = p.slice(a, b);
                  return c ? <mark key={a} className={c} data-fid={fid} title={on.find((x) => x.purpose)?.purpose || (on.some((x) => x.cls === 'mk') ? 'Marked by the desk' : undefined)}>{t}</mark> : <span key={a}>{t}</span>;
                })}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
