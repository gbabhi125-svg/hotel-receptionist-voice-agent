// Serverless function (Vercel) that turns bot text into real speech using Google Cloud
// Text-to-Speech, instead of relying on whatever voice the visitor's browser/OS ships.
// The API key stays server-side only (set as the GOOGLE_TTS_API_KEY env var on the
// Vercel project) and is never sent to the browser.

// One persona name used across every language where Google's Chirp3-HD tier is available,
// so the agent sounds like the same "Ava" however she's speaking. Falls back to the
// universally-available Standard tier if Chirp3-HD isn't reachable for some reason
// (quota, region, or a language still in preview).
const VOICE_MAP = {
  'en-IN': { primary: 'en-IN-Chirp3-HD-Aoede', fallback: 'en-IN-Standard-A' },
  'hi-IN': { primary: 'hi-IN-Chirp3-HD-Aoede', fallback: 'hi-IN-Standard-A' },
  'kn-IN': { primary: 'kn-IN-Chirp3-HD-Aoede', fallback: 'kn-IN-Standard-A' },
  'ta-IN': { primary: 'ta-IN-Chirp3-HD-Aoede', fallback: 'ta-IN-Standard-A' },
  'te-IN': { primary: 'te-IN-Chirp3-HD-Aoede', fallback: 'te-IN-Standard-A' },
  'ml-IN': { primary: 'ml-IN-Chirp3-HD-Aoede', fallback: 'ml-IN-Standard-A' },
  'mr-IN': { primary: 'mr-IN-Chirp3-HD-Aoede', fallback: 'mr-IN-Standard-A' },
  'bn-IN': { primary: 'bn-IN-Chirp3-HD-Aoede', fallback: 'bn-IN-Standard-A' },
  'gu-IN': { primary: 'gu-IN-Chirp3-HD-Aoede', fallback: 'gu-IN-Standard-A' },
  'pa-IN': { primary: 'pa-IN-Chirp3-HD-Aoede', fallback: 'pa-IN-Standard-A' }
};

async function synthesize(apiKey, text, languageCode, voiceName) {
  const resp = await fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode, name: voiceName },
        audioConfig: { audioEncoding: 'MP3', speakingRate: 0.98, pitch: 0 }
      })
    }
  );
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Google TTS ${resp.status}: ${errText}`);
  }
  return resp.json();
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }

  const apiKey = process.env.GOOGLE_TTS_API_KEY;
  if (!apiKey) {
    res.status(501).json({ error: 'GOOGLE_TTS_API_KEY is not configured on this deployment yet.' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }
  const text = (body.text || '').toString().slice(0, 1000);
  const lang = VOICE_MAP[body.lang] ? body.lang : 'en-IN';
  if (!text.trim()) {
    res.status(400).json({ error: 'Missing text' });
    return;
  }

  const voices = VOICE_MAP[lang];
  try {
    let result;
    try {
      result = await synthesize(apiKey, text, lang, voices.primary);
    } catch (primaryErr) {
      // Chirp3-HD can be unavailable for a preview-stage language or a quota hiccup;
      // fall back to the Standard tier, which is available everywhere, before giving up.
      result = await synthesize(apiKey, text, lang, voices.fallback);
    }
    const audioBuffer = Buffer.from(result.audioContent, 'base64');
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(audioBuffer);
  } catch (err) {
    res.status(502).json({ error: 'TTS synthesis failed', detail: String(err.message || err) });
  }
};
