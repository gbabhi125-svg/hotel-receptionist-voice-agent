// Serverless function (Vercel) that turns bot text into real speech using Deepgram's
// Flux TTS, instead of relying on whatever voice the visitor's browser/OS ships.
// The API key stays server-side only (set as the DEEPGRAM_API_KEY env var on the
// Vercel project) and is never sent to the browser.

// Flux TTS voice per language. Deepgram doesn't yet have a Flux voice for every one of
// our 10 languages: Malayalam and Punjabi have no Flux voice at all, and Kannada's only
// native (script-reading) voice is male, since there's no Kannada female voice yet.
// Where there's no entry, the server tells the client to fall back to the browser's
// own voice rather than guessing with a voice that won't actually read the language.
const VOICE_MAP = {
  'en-IN': 'flux-sienna-en',
  'hi-IN': 'flux-anjali-hi',
  'kn-IN': 'flux-manjunath-kn', // only native Kannada-script voice Deepgram currently has; male
  'ta-IN': 'flux-kavya-ta',
  'te-IN': 'flux-sravani-te',
  'mr-IN': 'flux-pooja-mr',
  'bn-IN': 'flux-afsana-bn',
  'gu-IN': 'flux-bhavna-gu'
  // 'ml-IN' and 'pa-IN' intentionally omitted: no Deepgram Flux voice exists for them yet.
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }

  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    res.status(501).json({ error: 'DEEPGRAM_API_KEY is not configured on this deployment yet.' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }
  const text = (body.text || '').toString().slice(0, 1900);
  const lang = body.lang || 'en-IN';
  if (!text.trim()) {
    res.status(400).json({ error: 'Missing text' });
    return;
  }

  const voiceModel = VOICE_MAP[lang];
  if (!voiceModel) {
    // No Deepgram voice for this language yet, tell the client to use its own browser voice.
    res.status(204).end();
    return;
  }

  try {
    const resp = await fetch(
      `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(voiceModel)}&encoding=mp3`,
      {
        method: 'POST',
        headers: {
          Authorization: `Token ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text })
      }
    );
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Deepgram TTS ${resp.status}: ${errText}`);
    }
    const audioBuffer = Buffer.from(await resp.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(audioBuffer);
  } catch (err) {
    res.status(502).json({ error: 'TTS synthesis failed', detail: String(err.message || err) });
  }
};
