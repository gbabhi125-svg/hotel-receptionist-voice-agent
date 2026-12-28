// The Indian women's voices Gemini Live can use, and a short sample of each one saying a real line
// from a call. Samples are made once and then kept by the CDN.

import { LiveAgent, hasLive } from './_live.mjs';

export const maxDuration = 60;

const api = 'https://generativelanguage.googleapis.com/v1beta/voices?type=prebuilt&pageSize=1000';
let known = null;
async function voices(){
  if (known) return known;
  const all = [];
  for (let page = '', i = 0; i < 60; i++){
    const r = await fetch(api + (page && '&pageToken=' + encodeURIComponent(page)), { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
    const j = await r.json();
    if (!r.ok) throw new Error('Google said ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
    all.push(...(j.voices || []));
    if (!(page = j.nextPageToken || j.next_page_token)) break;
  }
  return known = all.filter(v => /^(en|hi)-IN$/.test(v.language_code) && v.gender === 'female');
}

const wav = (sound, rate) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + sound.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(sound.length, 40);
  return Buffer.concat([h, sound]);
};

const HOW = 'You are Sini, a warm Indian woman around thirty at the front desk of a hotel, on the phone with a guest. Natural Indian accent in English and in Hindi, relaxed and friendly, never like an announcement. When you are given lines to say, say exactly those words, once, the way a real person would on the phone, and nothing else.';
const LINES = 'Hi, good evening! Grand Horizon Hotel, this is Sini. Hmm, for tomorrow? Yes, we have a Deluxe Room, it is four thousand five hundred a night, with breakfast. Haan ji, bilkul, parking bhi free hai. Aap kitne log aa rahe hain?';

function sample(voice, rate){
  return new Promise((done, fail) => {
    const sound = [], line = new LiveAgent(), end = setTimeout(() => { line.close(); fail(new Error('No voice in 40 s, after ' + JSON.stringify(line.timeline))); }, 40000);
    line.on('message', (d, binary) => {
      if (binary) return sound.push(d);
      const m = JSON.parse(d.toString());
      if (m.type === 'Welcome') line.send(JSON.stringify({ type: 'Settings', live: { prompt: HOW, voice }, audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: rate } }, agent: { greeting: LINES } }));
      if (m.type === 'AgentAudioDone'){ clearTimeout(end); console.log('Sample', voice, rate, '$' + line.cost.toFixed(5), JSON.stringify(line.usage), JSON.stringify(line.timeline)); line.close(); done(Buffer.concat(sound)); }
    });
    line.on('error', fail);
    line.on('close', () => fail(new Error('Google closed the line: ' + line.why)));
  });
}

export async function GET(req){
  if (!hasLive()) return Response.json({ error: 'GEMINI_API_KEY is not set here.' }, { status: 503 });
  try {
    const q = new URL(req.url).searchParams, list = await voices(), id = v => v.id;
    if (!q.get('voice')) {
      const lang = q.get('lang') || 'hi';
      return new Response(list.length + ' voices\n' + list.filter(v => v.language_code.startsWith(lang)).map(v => [v.id, v.pitch, v.description].join(' | ')).join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (!list.some(v => id(v) === q.get('voice'))) return Response.json({ error: 'Not one of the Indian voices.' }, { status: 404 });
    const rate = q.get('phone') ? 8000 : 24000;
    return new Response(wav(await sample(q.get('voice'), rate), rate), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } });
  } catch (e) { console.error('Voices failed', e.message); return Response.json({ error: e.message }, { status: 502 }); }
}
