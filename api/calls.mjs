// Private page of saved calls (last 7 days). Opens only with the password in CALLS_PASSWORD, set in Vercel.
import { list } from '@vercel/blob';
import { timingSafeEqual, createHash } from 'node:crypto';

const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ask = () => new Response('Password needed', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Four Leaf calls", charset="UTF-8"', 'Cache-Control': 'no-store' } });

export async function GET(req){
  const pass = process.env.CALLS_PASSWORD;
  if (!pass) return new Response('Closed. Set CALLS_PASSWORD in Vercel to open this page.', { status: 403 });
  const auth = req.headers.get('authorization') || '', given = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString().split(':').slice(1).join(':') : '';
  if (!given || !same(given, pass)) return ask();
  const { blobs } = await list({ prefix: 'calls/' });
  blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  const calls = await Promise.all(blobs.slice(0, 60).map(async b => {
    try { const r = await fetch(b.downloadUrl || b.url, { headers: { Authorization: 'Bearer ' + process.env.BLOB_READ_WRITE_TOKEN } }); return { number: b.pathname.split('/')[1], ...(await r.json()) }; }
    catch { return null; }
  }));
  const when = (t) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const body = calls.filter(Boolean).map(c => `<section><h2>${esc(c.number)} <small>${when(c.at)}${c.cut ? ' · cut off' : ''}</small></h2>${
    c.past.map(m => `<p class="${m.role === 'user' ? 'g' : 'v'}"><b>${m.role === 'user' ? 'Guest' : 'Vara'}</b>${esc(m.content)}</p>`).join('')}</section>`).join('') || '<p>No saved calls in the last 7 days.</p>';
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Four Leaf calls</title>
<style>body{margin:0;background:#f2f6f0;color:#16241c;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px}h1{color:#14563a;font-size:24px;margin:0 0 4px}
.note{color:#56675d;margin:0 0 20px}section{background:#fff;border:1px solid #d7e2d9;border-radius:16px;padding:14px 16px;margin:0 0 14px}h2{font-size:17px;margin:0 0 8px}small{color:#56675d;font-weight:400}
p{margin:6px 0;padding:8px 12px;border-radius:12px}p b{display:block;font-size:13px}.v{background:#e7f1e9}.v b{color:#1f7a4d}.g{background:#fbefd3}</style></head>
<body><main><h1>Saved calls</h1><p class="note">Newest first. Each call is kept for 7 days, then deleted.</p>${body}</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
