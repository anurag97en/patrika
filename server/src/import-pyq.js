// node server/src/import-pyq.js prelims.json [--mains]
// Prelims JSON: [{year, subject, topic?, qtype?, question, options:[4], answer:0-3, explanation?}]
// Mains JSON:   [{year, paper:'GS2', topic:'gs2-statutory-bodies', question, marks}]
// Importing real papers removes the sample items of that bank. Point DATABASE_URL (or NETLIFY_DB_URL)
// at the hosted database to import there.
import fs from 'node:fs';
import { ready, tx } from './db.js';

const file = process.argv[2];
if (!file) { console.error('usage: node server/src/import-pyq.js <file.json> [--mains]'); process.exit(1); }
const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
const mains = process.argv.includes('--mains');

await ready();
await tx(async (t) => {
  if (mains) {
    await t.run('DELETE FROM mains_pyqs WHERE sample=1');
    for (const r of rows) await t.run('INSERT INTO mains_pyqs (year, paper, topic_slug, question, marks) VALUES (?,?,?,?,?)', [r.year, r.paper, r.topic, r.question, r.marks ?? null]);
  } else {
    await t.run('DELETE FROM pyqs WHERE sample=1');
    for (const r of rows) {
      if (!Array.isArray(r.options) || r.options.length !== 4) throw new Error(`Each question needs 4 options: ${r.question?.slice(0, 50)}`);
      await t.run('INSERT INTO pyqs (year, subject, topic, qtype, question, options, answer, explanation) VALUES (?,?,?,?,?,?,?,?)',
        [r.year, r.subject, r.topic || null, r.qtype || 'direct', r.question, r.options, r.answer, r.explanation || '']);
    }
  }
});
console.log(`Imported ${rows.length} ${mains ? 'Mains' : 'Prelims'} questions`);
process.exit(0);
