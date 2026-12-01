// Public channels through Telegram's web preview (https://t.me/s/<channel>). No login needed.
// Gives text, links and photos. Files (PDFs) are listed by name only: downloading them needs the account mode.
import { JSDOM, VirtualConsole } from 'jsdom';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const BASE = process.env.TELEGRAM_WEB_BASE || 'https://t.me';

export function normaliseHandle(input) {
  const s = String(input || '').trim();
  const m = s.match(/(?:t\.me|telegram\.me)\/(?:s\/)?([A-Za-z0-9_]{4,64})/) || s.match(/^@?([A-Za-z0-9_]{4,64})$/);
  return m ? m[1] : null;
}

/** HTML of a message text → plain text with paragraph breaks, plus its links. */
export function htmlToText(el) {
  const links = [...el.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /^https?:\/\//.test(h));
  el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return { text: el.textContent.replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').trim(), links };
}

export function parsePage(html) {
  const doc = new JSDOM(html, { virtualConsole: new VirtualConsole() }).window.document;
  const title = doc.querySelector('.tgme_channel_info_header_title')?.textContent.trim() || null;
  const messages = [...doc.querySelectorAll('.tgme_widget_message[data-post]')].map((m) => {
    const id = Number(m.dataset.post.split('/').pop());
    const textEl = m.querySelector('.tgme_widget_message_text');
    const { text, links } = textEl ? htmlToText(textEl) : { text: '', links: [] };
    const photos = [...m.querySelectorAll('.tgme_widget_message_photo_wrap')]
      .map((p) => (p.getAttribute('style') || '').match(/url\(['"]?([^'")]+)['"]?\)/)?.[1]).filter(Boolean);
    const docs = [...m.querySelectorAll('.tgme_widget_message_document_title')].map((d) => ({ name: d.textContent.trim(), size: d.parentElement?.querySelector('.tgme_widget_message_document_extra')?.textContent.trim() || null }));
    const when = m.querySelector('.tgme_widget_message_date time, time[datetime]')?.getAttribute('datetime');
    return { id, date: when ? new Date(when) : null, text, links: [...new Set(links)], photos, docs, url: `https://t.me/${m.dataset.post}` };
  });
  const before = Number(doc.querySelector('.tme_messages_more[data-before]')?.dataset.before || 0) || null;
  return { title, messages, before };
}

/** Messages newer than sinceId, oldest first. Reads up to `maxPages` pages back. */
export async function fetchChannelWeb(handle, sinceId = 0, { maxPages = 5 } = {}) {
  let url = `${BASE}/s/${handle}`;
  let title = null; const all = [];
  for (let i = 0; i < maxPages; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`t.me answered ${r.status}`);
    const page = parsePage(await r.text());
    if (!page.messages.length && i === 0) throw new Error('No public posts. The channel may be private: use the Telegram account mode.');
    title ||= page.title;
    all.push(...page.messages);
    if (!page.before || page.messages.some((m) => m.id <= sinceId) || !sinceId) break;
    url = `${BASE}/s/${handle}?before=${page.before}`;
  }
  const seen = new Set();
  const msgs = all.filter((m) => m.id > sinceId && !seen.has(m.id) && seen.add(m.id)).sort((a, b) => a.id - b.id);
  return { title, messages: msgs.map((m) => ({ ...m, files: m.photos.map((u, k) => ({ kind: 'photo', name: `${handle}-${m.id}-${k + 1}.jpg`, fetchUrl: u })) })) };
}

export async function downloadUrl(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`download ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
