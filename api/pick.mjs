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

export async function GET(req){
  const q = new URL(req.url).searchParams, none = { headers: { 'Cache-Control': 'no-store' } };
  const voice = q.get('voice') || '', n = Number(q.get('n'));
  if (!VOICES.includes(voice) || !LINES[n]) return new Response('Not found', { status: 404 });
  const r = await speak(voice, n);
  if (!r.ok){ console.error('Pick', voice, n, r.status, (await r.text()).slice(0, 200)); return new Response('Voice unavailable', { status: 502, ...none }); }
  return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } });
}
