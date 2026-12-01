// AI page reader: sends one newspaper page (PDF page or photo) to a vision model and gets the articles back.
const KEY = process.env.LLM_API_KEY || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY;
const PROVIDER = (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();
const MODEL = process.env.LLM_VISION_MODEL || process.env.LLM_MODEL || (PROVIDER === 'anthropic' ? 'claude-sonnet-5-5' : 'gpt-4o');

// PDFs need Anthropic (document blocks); photos work with either provider.
export const llmVisionAvailable = () => Boolean(KEY);

const PROMPT = `This is one page of an Indian English newspaper. List every news article, editorial or explainer on it.
Skip advertisements, weather boxes, page furniture, puzzles and photo captions that stand alone.
Read multi-column articles in the right order. Copy the text exactly; do not summarise or add anything.
If an article is cut off and continues on another page, include what is on this page.
Return ONLY JSON: {"articles":[{"title":"","author":null,"dateline":null,"paragraphs":["",""]}]}`;

export async function aiReadPage({ kind, b64, mime }, page) {
  let text;
  if (PROVIDER === 'anthropic') {
    const block = kind === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
      : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };
    const r = await fetch(process.env.LLM_BASE_URL || 'https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content: [block, { type: 'text', text: PROMPT }] }] }),
    });
    if (!r.ok) throw new Error(`AI reader ${r.status}: ${(await r.text()).slice(0, 200)}`);
    text = (await r.json()).content.map((c) => c.text || '').join('');
  } else {
    if (kind === 'pdf') throw new Error('Reading PDF pages with AI needs LLM_PROVIDER=anthropic. Use the text-layer method, or upload page photos.');
    const r = await fetch((process.env.LLM_BASE_URL || 'https://api.openai.com/v1') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: MODEL, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }] }] }),
    });
    if (!r.ok) throw new Error(`AI reader ${r.status}: ${(await r.text()).slice(0, 200)}`);
    text = (await r.json()).choices[0].message.content;
  }
  const m = text.match(/\{[\s\S]*\}/);
  const j = JSON.parse(m ? m[0] : text);
  return (j.articles || []).filter((a) => a.title && a.paragraphs?.length).map((a) => ({ ...a, page, words: a.paragraphs.join(' ').split(/\s+/).length }));
}
