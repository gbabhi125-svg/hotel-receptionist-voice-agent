// Turns what the guest said into text with Deepgram. The page records each turn and posts it
// here, so listening doesn't depend on the browser's own speech recognition.

export const maxDuration = 20;

const LANGS = { 'en-IN': 'en-IN', 'hi-IN': 'hi', 'kn-IN': 'kn', 'ta-IN': 'ta', 'te-IN': 'te', 'ml-IN': 'ml', 'mr-IN': 'mr', 'bn-IN': 'bn', 'gu-IN': 'gu', 'pa-IN': 'pa' };

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

export async function transcribe(audio, type, lang){
  const qs = new URLSearchParams({ model: 'nova-3', language: !lang || lang === 'en-IN' || lang === 'hi-IN' ? 'multi' : LANGS[lang] || 'multi', smart_format: 'true' });
  const r = await fetch('https://api.deepgram.com/v1/listen?' + qs, {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'Content-Type': type },
    body: audio,
    signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 300));
  const data = await r.json();
  const alt = data.results && data.results.channels[0] && data.results.channels[0].alternatives[0];
  return (alt && alt.transcript || '').trim();
}

export async function POST(req){
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== req.headers.get('host')) return json(403, { error: 'Not allowed' });
  const params = new URL(req.url).searchParams;
  if (params.get('step')){
    console.log('Call step:', params.get('step').slice(0, 30), (params.get('detail') || '').replace(/[\r\n]/g, ' ').slice(0, 160));
    return new Response(null, { status: 204 });
  }
  if (!process.env.DEEPGRAM_API_KEY) return json(501, { error: 'DEEPGRAM_API_KEY is not configured.' });

  const audio = await req.arrayBuffer();
  if (!audio.byteLength || audio.byteLength > 3_000_000) return json(400, { error: 'Bad audio' });
  const type = (req.headers.get('content-type') || 'audio/webm').split(';')[0];
  const started = Date.now();
  try {
    const text = await transcribe(audio, type, params.get('lang'));
    console.log('Heard', audio.byteLength, 'bytes', type, text ? 'words' : 'nothing', Date.now() - started, 'ms');
    return json(200, { text });
  } catch (err){
    console.error('Transcription failed', type, audio.byteLength, String(err && err.message || err));
    return json(502, { error: 'Could not transcribe' });
  }
}
