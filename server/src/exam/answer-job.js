// Marks a submitted Mains answer (reads the photos first when it was handwritten).
import { one, run, J } from '../db.js';
import { getFile, listFiles, deletePrefix } from '../storage.js';
import { evaluateAnswer, transcribe } from './evaluate.js';

export async function modelFor(articleId) {
  if (!articleId) return null;
  return J((await one('SELECT mains_angle FROM articles WHERE id=?', [articleId]))?.mains_angle, null);
}

export async function markAnswer(a) {
  let text = a.text || '';
  if (a.source === 'photo') {
    const imgs = [];
    for (const k of await listFiles(`answers/${a.id}/`)) {
      const f = await getFile(k);
      imgs.push({ b64: f.data.toString('base64'), mime: f.meta.mime || 'image/jpeg' });
    }
    if (!imgs.length) throw new Error('The photos of this answer did not arrive. Send them again.');
    await run("UPDATE answers SET status='reading' WHERE id=?", [a.id]);
    text = await transcribe(imgs);
  }
  await run("UPDATE answers SET status='marking', text=? WHERE id=?", [text, a.id]);
  const fb = await evaluateAnswer({ question: a.question, marks: a.marks, text, model: await modelFor(a.article_id) });
  await run("UPDATE answers SET status='done', score=?, max_score=?, feedback=?, evaluated_by=?, error=NULL WHERE id=?", [fb.score, fb.max, fb, fb.by, a.id]);
  if (a.source === 'photo') await deletePrefix(`answers/${a.id}/`);
}

export async function answerJob({ id }) {
  const a = await one('SELECT * FROM answers WHERE id=?', [id]);
  if (!a) return;
  try { await markAnswer(a); } catch (e) { await run("UPDATE answers SET status='error', error=? WHERE id=?", [e.message.slice(0, 300), id]); }
}
