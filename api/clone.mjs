// The cloned voice saying things a receptionist says, to judge it before it goes on any call. Only these
// lines can be asked for, so nobody can use it to make her say something else.

import { hasClone, herClips, herVoice, speak, speakSarvam } from './_clone.mjs';

export const maxDuration = 60;
const LINES = [
  "Hi, good evening! Grand Horizon Hotel, this is Sini. How can I help you?",
  "हाँ जी, Deluxe Room मिल जाएगा। कितनी रात के लिए चाहिए?",
  "So, the Deluxe Room is four thousand five hundred a night, and breakfast is included.",
  "ठीक है राहुल जी, Thursday, thirty-first December से दो रात, दो लोग। Book कर दूँ?",
  "Oh no, sorry about that. Which room are you in? I'll send someone right away.",
  "अरे, मेरे हाथ में होता तो कर देती! Rate तो fixed है, लेकिन breakfast free है।",
  "Hmm, let me check with my team and call you back on that, okay?",
  "शुक्रिया राहुल जी, कल मिलते हैं। नमस्ते!"
];

// What does a listener hear? The sample goes to speech recognition and the words come back.
async function check(by, req){
  const said = await Promise.all(LINES.map(async (line, n) => {
    const sound = Buffer.from(await (await fetch(new URL(`/clone/${by === 'sarvam' ? 'sarvam' : 'fish'}-${n}.mp3`, req.url))).arrayBuffer());
    const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=multi&punctuate=true', { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY, 'Content-Type': 'audio/mpeg' }, body: sound });
    const d = await r.json(); return { line, heard: d.results?.channels[0].alternatives[0].transcript ?? d };
  }));
  return Response.json(said);
}
// How soon does she start speaking when the sound is asked for the way a call needs it?
async function speed(){
  await herClips(); const out = [];
  for (const [n, rate] of [[1, 24000], [2, 24000], [6, 8000], [3, 8000], [1, 8000]]){
    const t = Date.now(), r = await speakSarvam(LINES[n], { rate }), a = Date.now() - t; let first = 0, size = 0, pieces = 0;
    for await (const b of r.body){ first = first || Date.now() - t; size += b.length; pieces++; }
    out.push({ n, rate, answered: a, first, all: Date.now() - t, pieces, seconds: +(size / 2 / rate).toFixed(2) });
  }
  console.log('Sarvam clone speed ' + JSON.stringify(out)); return Response.json({ region: process.env.VERCEL_REGION, out });
}

export async function GET(req){
  const n = new URL(req.url).searchParams.get('line'), ask = new URL(req.url).searchParams;
  if (ask.get('her') !== null) return new Response(Buffer.from((await herClips())[ask.get('her')].audio).toString('base64'), { headers: { 'Content-Type': 'text/plain' } });
  if (ask.get('check')) return check(ask.get('check'), req);
  if (ask.get('speed')) return speed();
  if (n === null) return Response.json({ ready: hasClone(), lines: LINES }, { headers: { 'Cache-Control': 'no-store' } });
  if (!LINES[n]) return Response.json({ error: 'No such line' }, { status: 404 });
  if (!hasClone()) return Response.json({ error: 'FISH_API_KEY is not set' }, { status: 503 });
  try {
    const q = new URL(req.url).searchParams, sent = q.get('sent') === null ? 3 : q.get('sent') === 'saved' ? false : Number(q.get('sent')) | 0, t0 = Date.now();
    await (sent === false ? herVoice() : herClips());
    const by = q.get('by') === 'sarvam' ? 'Sarvam' : 'Fish', clip = Math.min(2, Number(q.get('clip')) | 0);
    const t1 = Date.now(), r = by === 'Sarvam' ? await speakSarvam(LINES[n], { format: 'mp3', clip }) : await speak(LINES[n], { format: 'mp3', sent }), t2 = Date.now(), pieces = [];
    let first = 0;
    for await (const b of r.body){ first = first || Date.now(); pieces.push(Buffer.from(b)); }
    const sound = Buffer.concat(pieces);
    console.log(`${by} clone line ${n} ${by === 'Sarvam' ? 'clip ' + clip : sent === false ? 'saved voice' : sent + ' clips sent'}: voice ready ${t1 - t0} ms, answered ${t2 - t1} ms, first sound ${first - t1} ms, all ${Date.now() - t1} ms, ${sound.length} bytes`);
    if (q.get('as') === 'text') return new Response(sound.toString('base64'), { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
    return new Response(sound, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': q.get('sent') === null ? 'public, max-age=86400, s-maxage=604800' : 'no-store' } });
  } catch (e) { console.error('Clone', e.message); return Response.json({ error: 'It did not work' }, { status: 502 }); }
}
