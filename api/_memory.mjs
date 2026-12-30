// Remembers a phone call for 7 days, by the caller's number, so a call that was cut off can carry on.
// Kept in a private Vercel Blob store. Nothing here is ever shown on the website.
import { put, list, del } from '@vercel/blob';

const ON = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN), WEEK = 7 * 864e5;
const key = (n) => 'calls/' + String(n).replace(/\D/g, '').slice(-10) + '/';

export async function recall(number){
  if (!ON() || !number) return null;
  try {
    const { blobs } = await list({ prefix: key(number) }), old = blobs.filter(b => Date.now() - new Date(b.uploadedAt) > WEEK);
    if (old.length) del(old.map(b => b.url)).catch(() => {});
    const last = blobs.filter(b => !old.includes(b)).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))[0];
    if (!last) return null;
    const r = await fetch(last.downloadUrl || last.url, { headers: { Authorization: 'Bearer ' + process.env.BLOB_READ_WRITE_TOKEN }, signal: AbortSignal.timeout(2500) });
    return r.ok ? await r.json() : null;
  } catch (e){ console.error('Recall failed', e.message); return null; }
}

export async function remember(number, past, cut){
  if (!ON() || !number || past.filter(m => m.role === 'user').length < 2) return;
  try { await put(key(number) + Date.now() + '.json', JSON.stringify({ at: Date.now(), cut, past: past.slice(-30) }), { access: 'private', contentType: 'application/json', addRandomSuffix: false }); }
  catch (e){ console.error('Remember failed', e.message); }
}

// What she is told about the earlier call.
export function earlier(m){
  if (!m) return '';
  const when = new Date(m.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return `\n\nTHE CONVERSATION BEFORE YOUR GREETING is AN EARLIER CALL from this phone number, on ${when}${m.cut ? ', which was cut off before it finished' : ''}. This is a new call. If the guest wants to carry on ("shall we continue", "हम कहाँ थे", "pichhli baat", or talks about that booking), first ask their name and check it is the name in the earlier call. If it matches, say you have it, and carry on from where the call stopped, without asking again for what they already gave and without welcoming them or listing the hotels again. If it doesn't match or they want something new, start fresh and never mention the earlier call.`;
}
