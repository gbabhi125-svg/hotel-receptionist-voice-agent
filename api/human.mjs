// Conversation clips of a real Hindi speaker, to judge her voice before cloning it. They come from Rasa by
// AI4Bharat, recorded for making synthetic voices and free to use with credit (CC BY 4.0).
// The recordings sit in 500 MB archives, so only the few megabytes needed are ever read.

export const maxDuration = 60;
const ARCHIVE = 'https://huggingface.co/datasets/sulabhkatiyar/indic-tts-mini-24k/resolve/8fe16c93456540d567f4ae952adb18ab173912b3/shards/hi/hi_F/hi_F_0000';
const FIRST = 48 * 1024 * 1024;

export const part = async (shard, from, size) => {
  const r = await fetch(ARCHIVE + shard + '.tar', { headers: { Range: `bytes=${from}-${from + size - 1}` } });
  if (r.status !== 206) throw new Error('Recordings answered ' + r.status);
  return Buffer.from(await r.arrayBuffer());
};

// A tar archive is a row of files, each behind a 512 byte label with its name and size.
export function files(b){
  const out = [];
  for (let at = 0; at + 512 <= b.length;){
    const name = b.toString('utf8', at, at + 100).replace(/\0.*$/s, ''), size = parseInt(b.toString('ascii', at + 124, at + 136), 8), kind = String.fromCharCode(b[at + 156]);
    if (!name || !Number.isFinite(size)) break;
    if (kind === '0' || kind === '\0') out.push({ name, from: at + 512, size });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

export async function GET(req){
  const q = new URL(req.url).searchParams, shard = Math.min(3, Math.max(0, Number(q.get('shard')) | 0)), from = Number(q.get('from')), size = Number(q.get('size'));
  try {
    if (q.get('from')){
      if (!Number.isInteger(from) || !Number.isInteger(size) || from < 0 || size < 1 || size > 3e6) return new Response('Bad clip', { status: 400 });
      const b = await part(shard, from, size);
      if (b.toString('ascii', 0, 4) !== 'fLaC') return new Response('Bad clip', { status: 400 });
      return new Response(b, { headers: { 'Content-Type': 'audio/flac', 'Cache-Control': 'public, max-age=604800, s-maxage=2592000' } });
    }
    const b = await part(shard, 0, FIRST), sound = {}, clips = [];
    for (const f of files(b)){
      const [id, type] = f.name.split('/').pop().split('.');
      if (type === 'flac') (sound[id] = sound[id] || {}).f = f;
      else if (type === 'json' && f.from + f.size <= b.length) try { (sound[id] = sound[id] || {}).j = JSON.parse(b.toString('utf8', f.from, f.from + f.size)); } catch (e) {}
    }
    for (const { f, j } of Object.values(sound)) if (f && j && j.style_class === 'conv' && j.duration_s >= 6 && j.duration_s <= 18) clips.push({ shard, from: f.from, size: f.size, seconds: j.duration_s, text: j.text });
    return Response.json({ clips: clips.sort((a, c) => c.seconds - a.seconds).slice(0, 60) }, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=2592000' } });
  } catch (e) { console.error('Human voice', e.message); return Response.json({ error: e.message }, { status: 502 }); }
}
