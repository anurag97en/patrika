// npm run seed [-- --reset]   (local database)
import { ready, rawQ } from './db.js';
import { seedIfEmpty } from './seed.js';

await ready();
if (process.argv.includes('--reset')) {
  for (const tbl of ['entity_cites', 'entities', 'in_news', 'quiz_questions', 'articles', 'pyqs', 'mains_pyqs', 'gs_topics']) await rawQ(`DELETE FROM ${tbl}`);
  await seedIfEmpty({ force: true });
}
const c = async (tbl) => (await rawQ(`SELECT COUNT(*)::int AS n FROM ${tbl}`))[0].n;
console.log({ articles: await c('articles'), quiz: await c('quiz_questions'), pyqs: await c('pyqs'), mains: await c('mains_pyqs'), entities: await c('entities'), in_news: await c('in_news') });
process.exit(0);
