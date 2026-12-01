// Every /api/* request lands here. The Express app is wrapped by serverless-http; this adapter turns the
// web Request of a modern Netlify Function into the event shape serverless-http expects, and back.
import serverless from 'serverless-http';
import { createApp } from '../../server/src/app.js';
import { ready } from '../../server/src/db.js';

const run = serverless(createApp(), { binary: ['image/*', 'application/pdf'] });

export default async (req, context) => {
  process.env.URL ||= context?.site?.url;
  await ready();
  const url = new URL(req.url);
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const body = hasBody ? Buffer.from(await req.arrayBuffer()) : null;
  const headers = Object.fromEntries(req.headers);
  const query = {}, multiQuery = {};
  for (const [k, v] of url.searchParams) { query[k] = v; (multiQuery[k] ||= []).push(v); }
  const r = await run({
    httpMethod: req.method, path: url.pathname, headers,
    multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, [v]])),
    queryStringParameters: query, multiValueQueryStringParameters: multiQuery,
    body: body && body.length ? body.toString('base64') : null, isBase64Encoded: Boolean(body && body.length),
    requestContext: { identity: { sourceIp: context?.ip } },
  }, {});
  const out = new Headers();
  for (const [k, v] of Object.entries(r.headers || {})) out.set(k, String(v));
  for (const [k, list] of Object.entries(r.multiValueHeaders || {})) { out.delete(k); for (const v of list) out.append(k, String(v)); }
  const payload = r.body == null ? null : r.isBase64Encoded ? Buffer.from(r.body, 'base64') : r.body;
  return new Response([204, 304].includes(r.statusCode) ? null : payload, { status: r.statusCode, headers: out });
};

export const config = { path: '/api/*' };
