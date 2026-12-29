// Short samples of the voices to choose from, for voices.html. Made by Google's speech model with the
// same voices the live call uses, then kept by the CDN so each is made only once.

export const maxDuration = 60;

const VOICES = ['en-in-commercial-5', 'en-in-csagent-5', 'en-in-concierge-3', 'en-in-podcaster-11', 'en-in-assistant-3', 'en-in-concierge-2', 'hi-in-tutor-7', 'hi-in-concierge-12'];
const LINES = 'Hi, good evening! Grand Horizon Hotel, this is Sini. Hmm, for tomorrow? Yeah, we have a Deluxe Room, it\'s four thousand five hundred a night, with breakfast. <short pause> अच्छा, हिंदी में? हाँ जी, बिल्कुल। Parking free है। आप कितने लोग आ रहे हैं?';
const STYLE = 'A warm Indian woman at a hotel front desk, on the phone with a guest. Relaxed, friendly, natural Indian accent, smiling, unhurried. Real conversation, not an announcement.';

// Sarvam's Indian voices, to compare.
const SARVAM = ['aparna_hi_customer', 'ishita_enhi_companion', 'shalini_enhi_companion', 'aarti_hi_customer', 'simran_enhi_customer'];
async function sarvam(speaker){
  if (!process.env.SARVAM_API_KEY) return Response.json({ error: 'SARVAM_API_KEY is not set here.' }, { status: 503 });
  const r = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: LINES.replace('<short pause> ', ''), language_code: 'hi-IN', model: 'bulbul:v4-flash', speaker, output_audio_codec: 'wav', speech_sample_rate: 24000 })
  });
  const j = await r.json().catch(() => ({})), sound = (j.audios || [])[0];
  if (!r.ok || !sound){ const why = JSON.stringify(j.error || j).slice(0, 300); console.error('Sarvam sample failed', speaker, r.status, why); return Response.json({ error: why }, { status: 502 }); }
  return new Response(Buffer.from(sound, 'base64'), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'public, max-age=604800, s-maxage=2592000' } });
}

export async function GET(req){
  const voice = new URL(req.url).searchParams.get('voice');
  if (SARVAM.includes(voice)) return sarvam(voice);
  if (!VOICES.includes(voice)) return Response.json({ voices: VOICES }, { status: voice ? 404 : 200 });
  if (!process.env.GEMINI_API_KEY) return Response.json({ error: 'GEMINI_API_KEY is not set here.' }, { status: 503 });
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gemini-3.8-flash-tts', input: [{ type: 'user_input', content: [{ type: 'text', text: LINES, annotations: [{ type: 'speech_metadata', style: STYLE }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] } })
  });
  const j = await r.json().catch(() => ({}));
  const sound = (j.steps || []).filter(s => s.type === 'model_output').flatMap(s => s.content || []).filter(c => c.type === 'audio').pop();
  if (!r.ok || !sound){ const why = JSON.stringify(j.error || j).slice(0, 300); console.error('Sample failed', voice, r.status, why); return Response.json({ error: why }, { status: r.status === 429 ? 429 : 502 }); }
  return new Response(Buffer.from(sound.data, 'base64'), { headers: { 'Content-Type': sound.mime_type || 'audio/wav', 'Cache-Control': 'public, max-age=604800, s-maxage=2592000' } });
}
