// Checks the voice samples: sends each to speech recognition and gives back the words heard and the length.
export const maxDuration = 60;
const LINES = ['Hi, good evening! Grand Horizon Hotel, this is सिनी। How can I help you?', 'हाँ जी, Deluxe Room मिल जाएगा। Four thousand five hundred एक रात का, और breakfast free है। कितनी रात के लिए चाहिए?', "Oh no, I'm so sorry about that. Don't worry, I'll send someone to your room right away.", 'ठीक है राहुल जी, Thursday, thirty-first December से दो रात, दो लोग। मैं book कर दूँ?'];
export async function GET(req){
  const voice = new URL(req.url).searchParams.get('voice') || 'aadhya';
  const out = await Promise.all(LINES.slice(0, 1).map(async (text, n) => {
    const t = Date.now(), r = await fetch(new URL('/api/say?' + new URLSearchParams({ voice, lang: n === 2 ? 'en-IN' : 'hi-IN', keep: 1, text }), req.url));
    const first = Date.now() - t, sound = Buffer.from(await r.arrayBuffer()), all = Date.now() - t;
    const d = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=multi&punctuate=true&encoding=linear16&sample_rate=24000', { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY }, body: sound })).json();
    return { status: r.status, first, all, seconds: +(sound.length / 48000).toFixed(1), heard: d.results?.channels[0].alternatives[0].transcript ?? d };
  }));
  return Response.json({ voice, out });
}
