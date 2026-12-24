import { ROOPA, askSarvam } from './_roopa.js';
export const maxDuration = 120;
const LINES = {
  greet: 'Hi, good afternoon! Grand Horizon Hotel, this is Ava. How can I help you?',
  rooms: 'Good evening! Yes, rooms are available for tomorrow. Deluxe Room is four thousand five hundred rupees per night, with breakfast. How many nights will you be staying?',
  fixed: "Haha, I wish! The rates are fixed, but breakfast and wifi are on us.",
  sorry: "Oh no, I'm so sorry about that. Which room are you in, and what's going wrong?",
  hinrom: 'Haan ji, Deluxe Room hai. Kab ke liye chahiye? Breakfast subah saat se saadhe das tak milta hai.',
  hindev: 'हाँ जी, Deluxe Room है। कब के लिए चाहिए? Breakfast सुबह सात से साढ़े दस तक मिलता है।'
};
const hear = async (b, lang) => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + lang + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY }, body: b })).json(); const a = j.results?.channels[0].alternatives[0]; return a ? a.confidence.toFixed(3) + ' ' + a.transcript : JSON.stringify(j).slice(0, 120); };
export async function GET(req){
  const u = new URL(req.url).searchParams, out = [];
  if (!process.env.SARVAM_API_KEY) return new Response('SARVAM_API_KEY is not set here');
  const list = u.getAll('t').length ? u.getAll('t').map((t, i) => ['t' + i, t]) : u.get('j').split(',').map(k => [k, LINES[k]]);
  for (const [k, t] of list) for (const v of (u.get('v') || 'roopa-companion').split(',')) {
    const t0 = Date.now(), r = await askSarvam(t, ROOPA[v] || v); if (!r.ok) { out.push({ job: v + '_' + k, status: r.status, err: (await r.text()).slice(0, 300) }); continue; }
    let first = 0; const parts = []; for await (const c of r.body) { first ||= Date.now() - t0; parts.push(Buffer.from(c)); }
    const b = Buffer.concat(parts); out.push({ job: v + '_' + k, type: r.headers.get('content-type'), first, all: Date.now() - t0, secs: +(b.length / 48000).toFixed(2), head: b.subarray(0, 4).toString('latin1') === 'RIFF' ? 'wav' : 'raw', heard: await hear(b.subarray(0, b.length & ~1), 'multi'), ...(u.get('quiet') ? {} : { pcm: b.toString('base64') }) });
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
