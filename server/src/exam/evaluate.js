// Evaluates a Mains answer. With an AI key: a UPSC-style examiner rubric. Without: a transparent
// heuristic (structure, coverage of the report's points, value-addition terms, examples, length).
const PROVIDER = (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();
const KEY = process.env.LLM_API_KEY || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY;
const MODEL = process.env.LLM_EVAL_MODEL || process.env.LLM_MODEL || (PROVIDER === 'anthropic' ? 'claude-sonnet-5-5' : 'gpt-4o-mini');

export const wordLimit = (marks) => (Number(marks) === 15 ? 250 : 150);
const countWords = (t) => (String(t).trim().match(/\S+/g) || []).length;
const half = (x) => Math.round(x * 2) / 2;

async function llm(content, maxTokens = 3000) {
  if (PROVIDER === 'anthropic') {
    const r = await fetch(process.env.LLM_BASE_URL || 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: 'user', content }] }),
    });
    if (!r.ok) throw new Error(`AI ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()).content.map((c) => c.text || '').join('');
  }
  const msg = typeof content === 'string' ? content : content.map((b) => (b.type === 'text' ? { type: 'text', text: b.text } : { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }));
  const r = await fetch((process.env.LLM_BASE_URL || 'https://api.openai.com/v1') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: msg }] }),
  });
  if (!r.ok) throw new Error(`AI ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).choices[0].message.content;
}

export const canReadHandwriting = () => Boolean(KEY);

/** Photos of a handwritten answer → text. */
export async function transcribe(images) {
  if (!KEY) throw new Error('Reading a handwritten answer needs an AI key on the server (LLM_API_KEY).');
  const blocks = images.map(({ b64, mime }) => ({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }));
  blocks.push({ type: 'text', text: 'These are photos of one handwritten exam answer, in page order. Transcribe it exactly as written: keep paragraph breaks, headings, bullet points and numbering. Do not correct or improve anything. Return only the text.' });
  return (await llm(blocks, 4000)).trim();
}

function modelPoints(model) {
  if (!model) return [];
  return [...(model.background || []), ...(model.positives || []), ...(model.concerns || []), ...(model.way_forward || [])];
}

const STOP = new Set('about above after again against their there these those which while would could should being other under where when with from that this have has had were been into also more most such than then them they what will your only very over between because through during before'.split(' '));
const stems = (t) => new Set((String(t).toLowerCase().match(/[a-z][a-z-]{4,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)));

export function heuristicEvaluate({ question, marks, text, model }) {
  const words = countWords(text);
  const limit = wordLimit(marks);
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const bullets = (text.match(/^\s*(?:[-•*]|\d+[.)]|[a-z][.)])\s+/gim) || []).length;
  const first = paras[0] || '', last = paras[paras.length - 1] || '';
  const intro = paras.length >= 2 && countWords(first) >= 12 && countWords(first) <= Math.max(60, words * 0.3);
  const conclusion = paras.length >= 3 && /\b(way forward|conclusion|to conclude|in sum|thus|hence|therefore|going forward|should|must|need to|ensure)\b/i.test(last);
  const body = paras.length >= 3 || bullets >= 3;

  const ans = stems(text);
  const points = modelPoints(model);
  const judged = points.map((p) => {
    const ps = [...stems(p)];
    const hit = ps.filter((w) => ans.has(w)).length;
    return { point: p, covered: ps.length ? hit / ps.length >= 0.34 : false };
  });
  const coverage = judged.length ? judged.filter((j) => j.covered).length / judged.length : Math.min(1, words / limit) * 0.6;
  const kw = (model?.keywords || []).map((k) => ({ k, ok: text.toLowerCase().includes(k.toLowerCase()) || [...stems(k)].some((w) => w.length >= 5 && ans.has(w)) }));
  const kwScore = kw.length ? kw.filter((x) => x.ok).length / kw.length : 0.5;
  const examples = /\d|e\.g\.|for example|for instance|such as|in the case of|committee|commission|article \d+|survey|index|report|act,? \d{4}/i.test(text);
  const ratio = words / limit;
  const lengthFit = ratio >= 0.7 && ratio <= 1.15 ? 1 : ratio < 0.7 ? Math.max(0, ratio / 0.7) : Math.max(0, 1 - (ratio - 1.15) * 2);
  const critical = /critically|examine|evaluate|analy[sz]e|assess/i.test(question);
  const bothSides = /\b(however|but|on the other hand|concern|challeng|criticis|limitation)\b/i.test(text) && /\b(benefit|help|positive|significan|advantage|strength|improv)\b/i.test(text);

  let total = 0.1 * intro + 0.15 * body + 0.1 * conclusion + 0.35 * coverage + 0.1 * kwScore + 0.1 * examples + 0.1 * lengthFit;
  if (critical && !bothSides) total -= 0.05;
  // UPSC-like calibration: a model answer by this yardstick earns about 70%; very short answers are scaled down
  let score = half(Math.max(0, total) * 0.7 * marks * (ratio < 0.5 ? ratio / 0.5 : 1));
  if (words < 40) score = Math.min(score, 1);

  const covered = judged.filter((j) => j.covered).map((j) => j.point);
  const missed = judged.filter((j) => !j.covered).map((j) => j.point);
  return {
    score, max: Number(marks), words, limit,
    summary: score >= marks * 0.5 ? 'A sound answer. Tighten the parts marked below to move into the top band.' : score >= marks * 0.35 ? 'An average answer. It needs more of the core points and a clearer structure.' : 'Below average. Cover the main points of the issue and give the answer a clear beginning, body and end.',
    structure: {
      intro: { ok: intro, comment: intro ? 'Has a separate opening.' : 'Open with one or two lines that set out the issue or define the key term.' },
      body: { ok: body, comment: body ? 'The body is broken into points.' : 'Break the body into short paragraphs or points, one idea each.' },
      conclusion: { ok: conclusion, comment: conclusion ? 'Ends with a conclusion or way forward.' : 'End with a balanced way forward rather than a summary.' },
    },
    demand: { met: !critical || bothSides, comment: critical ? (bothSides ? 'Looks at both sides, as the directive word asks.' : 'The directive word asks you to weigh both sides: add the concerns or the limits.') : 'Address every part of the question.' },
    covered, missed,
    value_addition: kw.filter((x) => !x.ok).map((x) => x.k).slice(0, 6),
    examples: examples ? 'Has data or examples.' : 'Add a figure, a committee, a judgment or a scheme to back the argument.',
    length: ratio < 0.7 ? `Short: ${words} of about ${limit} words.` : ratio > 1.15 ? `Long: ${words} words against about ${limit}. In the exam, space and time are fixed.` : `Good length: ${words} words.`,
    better_intro: model?.issue ? `Try opening with the issue in one line: ${model.issue}` : null,
    better_conclusion: model?.way_forward?.[0] ? `Try ending with a way forward, for example: ${model.way_forward[0]}` : null,
  };
}

export async function evaluateAnswer({ question, marks, text, model }) {
  if (KEY) {
    try {
      const limit = wordLimit(marks);
      const ref = model ? `\nReference points from the source report (may be incomplete; credit other valid points):\n- ${modelPoints(model).join('\n- ')}\nUseful terms: ${(model.keywords || []).join(', ')}\n` : '';
      const raw = await llm(`You are an experienced UPSC Civil Services Mains examiner. Evaluate this answer strictly, as UPSC does: an average answer earns 35–45% of the marks, only an outstanding one earns above 60%.

Question (${marks} marks, about ${limit} words): ${question}
${ref}
Candidate's answer (${countWords(text)} words):
"""
${text.slice(0, 12000)}
"""

Return ONLY JSON:
{"score": number from 0 to ${marks} in steps of 0.5,
 "summary": "one or two lines",
 "structure": {"intro": {"ok": bool, "comment": ""}, "body": {"ok": bool, "comment": ""}, "conclusion": {"ok": bool, "comment": ""}},
 "demand": {"met": bool, "comment": "did it answer what the directive word and every part of the question ask"},
 "covered": ["points the answer makes well"],
 "missed": ["important points it leaves out"],
 "value_addition": ["data, judgments, committees, schemes or terms that would lift it"],
 "examples": "comment on use of evidence",
 "length": "comment on length",
 "better_intro": "a stronger 1–2 line opening for this answer",
 "better_conclusion": "a stronger 1–2 line ending"}`);
      const j = JSON.parse((raw.match(/\{[\s\S]*\}/) || [raw])[0]);
      return { ...j, score: half(Math.min(Number(marks), Math.max(0, Number(j.score) || 0))), max: Number(marks), words: countWords(text), limit, by: 'llm' };
    } catch (e) {
      console.warn('AI evaluation failed, using heuristic:', e.message);
    }
  }
  return { ...heuristicEvaluate({ question, marks, text, model }), by: 'heuristic' };
}
