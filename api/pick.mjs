// Sini's own lines in voices from Murf and Smallest, for pick.html. It says only these lines, and
// each sound is kept by the CDN, so nobody can use it to spend the credit. Calls don't use this file.

export const maxDuration = 60;

const VOICES = ['murf:hi-IN-kavya', 'murf:en-IN-anisha', 'murf:hi-IN-neeta', 'murf:en-IN-priya', 'smallest:zariya', 'smallest:khushi', 'smallest:rhea', 'smallest:meher'];
const LINES = [
  { text: 'Hi, good evening! Grand Horizon Hotel, this is सिनी। How can I help you?', en: true },
  { text: 'हाँ जी, Deluxe Room मिल जाएगा। Four thousand five hundred एक रात का, और breakfast free है। कितनी रात के लिए चाहिए?' },
  { text: "Oh no, I'm so sorry about that. Don't worry, I'll send someone to your room right away.", en: true },
  { text: 'ठीक है राहुल जी, Thursday, thirty-first December से दो रात, दो लोग। मैं book कर दूँ?' }
];

const murf = (path, more) => fetch('https://' + path, { ...more, headers: { 'api-key': process.env.MURF_API_KEY, 'Content-Type': 'application/json' } });
const smallest = (path, more) => fetch('https://api.smallest.ai/waves/v1/' + path, { ...more, headers: { Authorization: `Bearer ${process.env.SMALLEST_API_KEY}`, 'Content-Type': 'application/json' } });

// 24 kHz, 16-bit, mono samples.
function speak(voice, n){
  const [from, id] = voice.split(':'), line = LINES[n];
  return from === 'murf'
    ? murf('us-east.api.murf.ai/v1/speech/stream', { method: 'POST', body: JSON.stringify({ text: line.text, voiceId: id, locale: line.en ? 'en-IN' : 'hi-IN', model: 'falcon-2.1', format: 'PCM', sampleRate: 24000 }) })
    : smallest('tts', { method: 'POST', body: JSON.stringify({ text: line.text, voice_id: id, language: 'hi', model: 'lightning_v3.1_pro', output_format: 'pcm', sample_rate: 24000 }) });
}

// How fast a voice starts, how long and loud the line is, and what a listener hears.
async function check(voice, n){
  const t0 = Date.now(), r = await speak(voice, n);
  if (!r.ok) return { voice, n, status: r.status, why: (await r.text()).slice(0, 200) };
  let first = 0; const parts = [];
  for await (const c of r.body){ first = first || Date.now() - t0; parts.push(c); }
  const pcm = Buffer.concat(parts), s = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1)));
  let sum = 0, top = 0; for (const x of s){ sum += x * x; top = Math.max(top, Math.abs(x)); }
  const pitch = []; const W = 960;
  for (let i = 0; i + W * 2 < s.length; i += W * 2){
    let e = 0; for (let k = 0; k < W; k++) e += s[i + k] ** 2; if (Math.sqrt(e / W) < 900) continue;
    let best = 0, at = 0; for (let lag = 60; lag < 200; lag++){ let c = 0, f = 0; for (let k = 0; k < W; k++){ c += s[i + k] * s[i + k + lag]; f += s[i + k + lag] ** 2; } const v = c / Math.sqrt(e * f + 1); if (v > best + 0.02){ best = v; at = lag; } }
    if (best > 0.6) pitch.push(24000 / at);
  }
  pitch.sort((a, b) => a - b); const q = (p) => Math.round(pitch[Math.floor(pitch.length * p)] || 0);
  const heard = await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=multi&encoding=linear16&sample_rate=24000', { method: 'POST', headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'Content-Type': 'application/octet-stream' }, body: pcm }).then(x => x.json()).catch(() => ({}));
  return { voice, n, first, all: Date.now() - t0, type: r.headers.get('content-type'), head: pcm.subarray(0, 4).toString('latin1').replace(/[^\x20-\x7e]/g, '.'), seconds: +(s.length / 24000).toFixed(2), rms: +(Math.sqrt(sum / s.length) / 32768).toFixed(3), peak: +(top / 32768).toFixed(2), pitch: [q(0.1), q(0.5), q(0.9)], heard: heard.results?.channels?.[0]?.alternatives?.[0]?.transcript };
}

export async function GET(req){
  const q = new URL(req.url).searchParams, none = { headers: { 'Cache-Control': 'no-store' } };
  if (q.get('list') === 'murf'){
    const r = await murf('api.murf.ai/v1/speech/voices?model=falcon-2.1'), j = await r.json().catch(() => null);
    if (!Array.isArray(j)) return Response.json({ status: r.status, j }, none);
    return Response.json(j.filter(v => /female/i.test(v.gender) && v.supportedLocales?.['hi-IN']).map(v => [v.voiceId, v.displayName, v.description, v.locale, Object.keys(v.supportedLocales).filter(l => /-IN$/.test(l)).join(' ')]), none);
  }
  if (q.get('list') === 'smallest'){
    const r = await smallest('lightning-v3.1-pro/get_voices'), j = await r.json().catch(() => null), all = j?.voices || j;
    if (!Array.isArray(all)) return Response.json({ status: r.status, j }, none);
    return Response.json(all.filter(v => /female/i.test(JSON.stringify(v.tags || v)) && /indian|hindi/i.test(JSON.stringify(v.tags || v))), none);
  }
  if (q.get('check')) return Response.json(await Promise.all(q.get('check').split(',').slice(0, 5).map(v => check(v, Number(q.get('n')) || 0).catch(e => ({ voice: v, why: e.message })))), none);
  const voice = q.get('voice') || '', n = Number(q.get('n'));
  if (!VOICES.includes(voice) || !LINES[n]) return new Response('Not found', { status: 404 });
  const r = await speak(voice, n);
  if (!r.ok){ console.error('Pick', voice, n, r.status, (await r.text()).slice(0, 200)); return new Response('Voice unavailable', { status: 502, ...none }); }
  return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } });
}
