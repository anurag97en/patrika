// Turns a raw article into an exam-ready report: GS mapping, In short, desk marks,
// quiz questions and extracted knowledge (case laws, data, committees, best practices).
// Uses an LLM when LLM_API_KEY is set, otherwise a deterministic heuristic.
import { SUBJECTS, IN_NEWS_KINDS, classify, tagsFor } from '../taxonomy.js';

const PROVIDER = (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();
const KEY = process.env.LLM_API_KEY || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY;
const MODEL = process.env.LLM_MODEL || (PROVIDER === 'anthropic' ? 'claude-sonnet-5-5' : 'gpt-4o-mini');
const BASE = process.env.LLM_BASE_URL; // optional, for OpenAI-compatible gateways

export const llmEnabled = () => Boolean(KEY);

const SCHEMA = `Return ONLY a JSON object with these keys:
{
 "relevance": 0-10 (UPSC Civil Services relevance; crime, sport, celebrity, local civic news score <=2),
 "type": "news" | "explained" | "editorial" | "feature",
 "short_title": "<= 9 words, plain",
 "kicker": "<= 6 words gist, e.g. 'Judicial member on PMLA Benches'",
 "summary": "1-2 sentences",
 "subject": one of [${Object.keys(SUBJECTS).map((s) => `"${s}"`).join(', ')}],
 "mains": true if useful for a Mains answer (analysis, arguments, data),
 "in_short": ["5-7 bullets, simple English, each <= 30 words; wrap 1-2 exam keywords per bullet in **double asterisks**"],
 "marks": ["2-4 sentences copied EXACTLY from the article that an aspirant must remember"],
 "keywords": ["3-6 search tags"],
 "case_laws": [{"name":"", "court":"Supreme Court|High Court|...", "year":"", "points":["what it held, 1-3 bullets"]}],
 "key_data": [{"source":"e.g. PLFS", "edition":"e.g. PLFS 2025", "text":"figure stated as 'Label: value'"}],
 "committees": [{"name":"", "year":"", "points":["what it said or did"]}],
 "best_practices": [{"actor":"state/city/country/institution", "points":["what it does well"]}],
 "quiz": [{"question":"UPSC Prelims style MCQ","options":["a","b","c","d"],"answer":0-3,"explanation":"why, statement by statement"}]  (1-2 items),
 "rel_prelims": 0-10 (how much factual, askable material for Prelims: places, schemes, bodies, species, reports, articles of the Constitution),
 "rel_mains": 0-10 (how useful for a Mains answer: an issue with arguments, data, examples, reforms),
 "prelims": {
   "in_news": [{"kind": one of [${Object.keys(IN_NEWS_KINDS).map((k) => `"${k}"`).join(', ')}], "name": "", "note": "one line: what it is and the fact an examiner would test (location, ministry, year, parent body)"}],
   "facts": ["2-5 crisp facts, each <= 25 words, of the kind that become a Prelims statement"]
 },
 "mains_angle": {
   "issue": "the underlying issue or debate in one line",
   "background": ["1-2 points of context"],
   "positives": ["significance / benefits / arguments in favour"],
   "concerns": ["challenges / criticism / risks"],
   "way_forward": ["reforms, recommendations, what should be done"],
   "keywords": ["value-addition terms, committee names, constitutional provisions to drop into an answer"],
   "question": "a probable UPSC Mains question on this issue, with a directive word (discuss / examine / critically analyse)",
   "marks": 10 or 15
 }
}
Use empty arrays when nothing applies. Never invent facts not in the article.`;

async function callLLM(prompt) {
  if (PROVIDER === 'anthropic') {
    const r = await fetch(BASE || 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 6000, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    return j.content.map((c) => c.text || '').join('');
  }
  const r = await fetch((BASE || 'https://api.openai.com/v1') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: MODEL, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).choices[0].message.content;
}

function parseJSON(s) {
  const m = s.match(/\{[\s\S]*\}/);
  return JSON.parse(m ? m[0] : s);
}

export async function enrich({ title, paragraphs, typeHint, source }) {
  if (KEY) {
    try {
      const text = paragraphs.join('\n\n').slice(0, 14000);
      const raw = await callLLM(`You are the desk editor of a UPSC current-affairs service. Read this ${source} article and prepare it for aspirants.\n\nTITLE: ${title}\n\nARTICLE:\n${text}\n\n${SCHEMA}`);
      const j = parseJSON(raw);
      const subj = SUBJECTS[j.subject] ? j.subject : classify(title + ' ' + text).subject;
      const all = paragraphs.join(' ');
      return normalise({ ...j, subject: subj, marks: (j.marks || []).filter((m) => all.includes(m)), type: j.type || typeHint, enriched_by: 'llm' }, title, paragraphs);
    } catch (e) {
      console.warn('  LLM enrichment failed, using heuristic:', e.message);
    }
  }
  return heuristic({ title, paragraphs, typeHint });
}

function normalise(j, title, paragraphs) {
  const s = SUBJECTS[j.subject];
  const words = paragraphs.join(' ').split(/\s+/).length;
  return {
    relevance: j.relevance ?? 5,
    type: j.type || 'news',
    short_title: j.short_title || title,
    kicker: j.kicker || '',
    summary: j.summary || '',
    subject: j.subject,
    gs_paper: s.paper,
    gs_topic: s.topic,
    syllabus_tags: tagsFor(j.subject, title + ' ' + paragraphs.join(' ')),
    mains: !!j.mains,
    in_short: j.in_short || [],
    marks: j.marks || [],
    keywords: j.keywords || [],
    case_laws: j.case_laws || [],
    key_data: j.key_data || [],
    committees: j.committees || [],
    best_practices: j.best_practices || [],
    quiz: (j.quiz || []).filter((q) => q.options?.length === 4 && q.answer >= 0 && q.answer < 4),
    read_minutes: Math.max(1, Math.round(words / 200)),
    enriched_by: j.enriched_by || 'heuristic',
    ...examAngles({ title, paragraphs, type: j.type || 'news', subject: j.subject, keywords: j.keywords || [], summary: j.summary || '', given: j }),
  };
}

// ---------------- Prelims and Mains angles ----------------
const clip = (t, n = 170) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t);
const uniqBy = (arr, key) => { const seen = new Set(); return arr.filter((x) => { const k = key(x).toLowerCase(); return seen.has(k) ? false : seen.add(k); }); };

const IN_NEWS_PATTERNS = [
  ['law', /\bArticles? \d+[A-Z]?(?:\(\d+\))?(?: and \d+[A-Z]?)?/g],
  ['law', /\b(?:[A-Z][\w()'-]*\s){1,7}Act(?:,)?\s(?:of\s)?\d{4}/g],
  ['law', /\b\d{1,3}(?:st|nd|rd|th) (?:Constitutional )?Amendment\b/g],
  ['law', /\b(?:Bharatiya [A-Z][a-z]+ [A-Z][a-z]+(?: [A-Z][a-z]+)?)\b/g],
  ['scheme', /\b(?:[A-Z][\w-]*\s){1,5}(?:Yojana|Scheme|Mission|Abhiyan|Programme|Initiative)\b/g],
  ['body', /\b(?:[A-Z][\w&-]*\s){0,6}(?:Authority|Commission|Council|Board|Bureau|Agency|Tribunal|Organisation|Organization|Directorate|Institute)(?: of(?: [A-Z][\w-]*){1,4})?\b/g],
  ['report', /\b(?:[A-Z][\w-]*\s){1,6}(?:Index|Report|Survey|Outlook|Rankings?)\b/g],
  ['place', /\b(?:[A-Z][a-z]+\s){1,3}(?:National Park|Tiger Reserve|Wildlife Sanctuary|Sanctuary|Biosphere Reserve|Lake|River|Islands?|Strait|Sea|Gulf|Pass|Valley|Port|Dam|Glacier|Plateau)\b/g],
  ['species', /\b(?:[A-Z][a-z]+\s)?(?:[a-z]+-)?(?:tigers?|leopards?|turtles?|frogs?|butterfl(?:y|ies)|vultures?|dolphins?|elephants?|rhinos?|orchids?|corals?|mangroves?|bustards?|cheetahs?|lions?|pangolins?|sharks?|whales?)\b/g],
  ['term', /\b(?:CRISPR|quantum [a-z]+|semiconductors?|exoplanets?|black holes?|gene editing|green hydrogen|carbon capture|blockchain|foundation models?|large language models?|electrolys[ie]rs?|nuclear fusion|mRNA vaccines?|solar particle events?|geostationary orbit)\b/gi],
];
const NOT_A_NAME = /^(The|This|That|These|Those|A|An|In|On|At|Its|Their|Our|His|Her|Under|Since|From|For|By|With|And|But|If|As)\s/;

function prelimsHeuristic(title, paragraphs) {
  const sents = paragraphs.flatMap(sentences);
  const text = paragraphs.join(' ');
  const items = [];
  for (const [kind, re] of IN_NEWS_PATTERNS) {
    for (const m of text.matchAll(re)) {
      let name = m[0].trim().replace(NOT_A_NAME, '').replace(/,$/, '');
      if (name.length < 4 || name.split(' ').length > 9) continue;
      if (kind === 'body' && /^(Authority|Commission|Council|Board|Bureau|Agency|Tribunal)$/.test(name)) continue;
      const sent = sents.find((x) => x.includes(m[0].trim())) || '';
      items.push({ kind, name, note: clip(sent) });
    }
  }
  // acronyms explained in brackets: "Food Safety and Standards Authority of India (FSSAI)"
  for (const m of text.matchAll(/((?:[A-Z][\w-]*\s(?:of\s|and\s|for\s|on\s)?){2,8})\(([A-Z]{2,8})\)/g)) {
    const name = `${m[1].trim()} (${m[2]})`;
    if (!items.some((i) => name.includes(i.name) || i.name.includes(m[1].trim()))) items.push({ kind: 'body', name, note: clip(sents.find((x) => x.includes(m[2])) || '') });
  }
  // drop names contained in a longer one ("National Green Hydrogen" inside "National Green Hydrogen Mission")
  const uniq = uniqBy(items, (i) => i.name);
  const in_news = uniq.filter((i) => !uniq.some((o) => o !== i && o.name.length > i.name.length && o.name.toLowerCase().includes(i.name.toLowerCase()))).slice(0, 8);
  const facts = sents
    .filter((x) => /\b(1[89]\d{2}|20\d{2})\b|\b\d+(?:\.\d+)?\s?(?:%|per cent|crore|lakh|km|million|billion|tonnes|members)\b|\b(?:set up|established|constituted|launched|under (?:the|Section|Article)|headquartered|chaired by|nodal)\b/i.test(x))
    .filter((x) => x.length < 240)
    .slice(0, 5)
    .map((x) => clip(x, 220));
  return { in_news, facts };
}

const CUE = {
  positives: /\b(benefit|help(?:s|ed)?|improv|boost|enabl|strengthen|aims? to|will allow|significan|opportunit|welcome|potential|ensur|empower|efficien|transparen)/i,
  concerns: /\b(concern|challeng|risk|criticis|problem|threat|lack|shortfall|delay|harm|vulnerab|worr|fear|however|but |gap|burden|crowd(?:s|ed)? out|declin|unspent|violat|misuse)/i,
  way_forward: /\b(should|must|need(?:s)? to|recommend|suggest|urged|call(?:ed)? for|way forward|would be better|sounder|ought|has to)\b/i,
};

function mainsHeuristic({ title, paragraphs, type, subject, keywords, summary }) {
  const sents = paragraphs.flatMap(sentences).map((x) => clip(x, 230));
  const used = new Set();
  const pick = (re, n) => sents.filter((x) => re.test(x) && !used.has(x) && used.add(x)).slice(0, n);
  const way_forward = pick(CUE.way_forward, 3);
  const concerns = pick(CUE.concerns, 3);
  const positives = pick(CUE.positives, 3);
  const background = sents.filter((x) => !used.has(x)).slice(0, 2);
  const topic = title.replace(/[?.]+$/, '').trim();
  const opinion = type === 'editorial' || type === 'explained';
  const question = opinion
    ? `“${topic}.” Critically examine the issue and suggest a way forward.`
    : `“${topic}.” In this context, discuss the significance of the move and the challenges in carrying it out.`;
  return {
    issue: summary || clip(sents[0] || title, 200),
    background, positives, concerns, way_forward,
    keywords: keywords.slice(0, 6),
    question,
    marks: opinion ? 15 : 10,
  };
}

/** Prelims and Mains orientation; uses what the LLM gave and fills the gaps with the heuristic. */
export function examAngles({ title, paragraphs, type, subject, keywords, summary, given = {} }) {
  const ph = prelimsHeuristic(title, paragraphs);
  const gp = given.prelims || {};
  const prelims = {
    in_news: (gp.in_news?.length ? gp.in_news : ph.in_news).filter((i) => i && i.name && IN_NEWS_KINDS[i.kind]),
    facts: gp.facts?.length ? gp.facts : ph.facts,
  };
  const gm = given.mains_angle || {};
  const mh = gm.question ? null : mainsHeuristic({ title, paragraphs, type, subject, keywords, summary });
  const mains_angle = mh ? mh : {
    issue: gm.issue || summary, background: gm.background || [], positives: gm.positives || [], concerns: gm.concerns || [],
    way_forward: gm.way_forward || [], keywords: gm.keywords || keywords, question: gm.question, marks: [10, 15].includes(Number(gm.marks)) ? Number(gm.marks) : 10,
  };
  const words = paragraphs.join(' ').split(/\s+/).length;
  const relP = given.rel_prelims ?? Math.min(10, 2 + prelims.in_news.length + Math.min(3, prelims.facts.length));
  const relM = given.rel_mains ?? Math.min(10, (type === 'editorial' ? 6 : type === 'explained' ? 5 : 2)
    + Math.min(2, Math.floor(words / 450)) + (mains_angle.concerns.length ? 1 : 0) + (mains_angle.way_forward.length ? 1 : 0));
  return { prelims, mains_angle, rel_prelims: Math.round(relP), rel_mains: Math.round(relM) };
}

// ---------------- heuristic fallback ----------------
const STOP = new Set('the a an of to in and or for on at by with from is are was were be been has have had it its this that as which who will would can could said not but also their they he she his her than more into about after over under such these those there then all any some one two'.split(' '));

export const sentences = (p) => p.match(/[^.!?]+(?:[.!?]+["’”)]?|$)/g)?.map((s) => s.trim()).filter((s) => s.length > 25) || [];

function heuristic({ title, paragraphs, typeHint }) {
  const all = paragraphs.join(' ');
  const cls = classify(title + ' ' + all);
  const sents = paragraphs.flatMap(sentences);
  const freq = {};
  for (const w of all.toLowerCase().match(/[a-z][a-z-]{2,}/g) || []) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
  const titleWords = new Set((title.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w)));
  const scored = sents.map((s, i) => {
    const ws = s.toLowerCase().match(/[a-z][a-z-]{2,}/g) || [];
    let sc = ws.reduce((a, w) => a + (freq[w] || 0) + (titleWords.has(w) ? 4 : 0), 0) / Math.sqrt(ws.length + 1);
    if (/\d/.test(s)) sc *= 1.25;
    if (i < 3) sc *= 1.3;
    if (/[“"]/.test(s)) sc *= 0.8;
    return { s, i, sc };
  });
  const top = [...scored].sort((a, b) => b.sc - a.sc);
  const inShort = top.slice(0, 6).sort((a, b) => a.i - b.i).map(({ s }) => boldKeyTerms(s));
  const marks = top.slice(0, 3).sort((a, b) => a.i - b.i).map((x) => x.s);
  const keywords = Object.entries(freq).filter(([w]) => w.length > 4).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  const caps = [...new Set(all.match(/\b(?:[A-Z][a-zA-Z]+\s){1,4}(?:Committee|Commission|Panel)\b/g) || [])];
  const cases = [...new Set(all.match(/\b[A-Z][\w.]*(?:\s[A-Z][\w.]*)*\s(?:v\.|vs\.?|versus)\s[A-Z][\w.]*(?:\s[A-Z][\w.]*){0,4}/g) || [])];
  const type = typeHint === 'news' && /^(why|how|what|explained)/i.test(title) ? 'explained' : typeHint;
  return normalise({
    relevance: 5,
    type,
    short_title: title.length > 70 ? title.slice(0, 67) + '…' : title,
    kicker: keywords.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(', '),
    summary: top[0]?.s || '',
    subject: cls.subject,
    mains: type !== 'news' || all.length > 4000,
    in_short: inShort,
    marks,
    keywords,
    case_laws: cases.slice(0, 3).map((name) => ({ name, court: /high court/i.test(all) ? 'High Court' : 'Supreme Court', year: '', points: [sents.find((s) => s.includes(name)) || ''] })),
    committees: caps.slice(0, 3).map((name) => ({ name: name.trim().replace(/^The\s+/, ''), year: '', points: [sents.find((s) => s.includes(name.trim())) || ''] })),
    key_data: [],
    best_practices: [],
    quiz: numberCloze(sents, title),
    enriched_by: 'heuristic',
  }, title, paragraphs);
}

function boldKeyTerms(s) {
  // bold the first acronym (or else a capitalised multi-word name not at the start) and the first figure
  let out = /\b[A-Z]{2,}\b/.test(s)
    ? s.replace(/\b([A-Z]{2,}(?:[\s-][A-Z]{2,})?)\b/, '**$1**')
    : s.replace(/(?<=\s)((?:[A-Z][a-z]+\s){1,3}[A-Z][a-z]+)\b/, '**$1**');
  out = out.replace(/(?<![*\w])(\d[\d,.]*\d|\d)((?:\s?(?:%|per cent|crore|lakh|billion|million))?)(?![\w*])/, '**$1$2**');
  return out;
}

function numberCloze(sents, title) {
  const s = sents.find((x) => /\b\d{1,3}(?:[.,]\d+)?\s?(%|per cent|crore|lakh|years|months|members|judges)\b/.test(x) && x.length < 260);
  if (!s) return [];
  const m = s.match(/\b(\d{1,3}(?:[.,]\d+)?)\s?(%|per cent|crore|lakh|years|months|members|judges)\b/);
  const n = parseFloat(m[1].replace(',', ''));
  const opts = [...new Set([n, Math.round(n * 1.5) || n + 2, Math.max(1, Math.round(n / 2)), n + 10])].slice(0, 4);
  while (opts.length < 4) opts.push(opts[opts.length - 1] + 3);
  const shuffled = opts.map((v) => [v, Math.random()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  return [{
    question: `In the context of “${title}”, fill in the blank: ${s.replace(m[0], `____ ${m[2]}`)}`,
    options: shuffled.map((v) => `${v} ${m[2]}`),
    answer: shuffled.indexOf(n),
    explanation: `The report states: “${s}”`,
  }];
}
