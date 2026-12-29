// The cloned voice saying things a receptionist says, to judge it before it goes on any call. Only these
// lines can be asked for, so nobody can use it to make her say something else.

import { hasClone, speak } from './_clone.mjs';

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

export async function GET(req){
  const n = new URL(req.url).searchParams.get('line');
  if (n === null) return Response.json({ ready: hasClone(), lines: LINES }, { headers: { 'Cache-Control': 'no-store' } });
  if (!LINES[n]) return Response.json({ error: 'No such line' }, { status: 404 });
  if (!hasClone()) return Response.json({ error: 'FISH_API_KEY is not set' }, { status: 503 });
  try {
    const began = Date.now(), r = await speak(LINES[n], { format: 'mp3' }), sound = Buffer.from(await r.arrayBuffer());
    console.log('Clone line', n, sound.length, 'bytes', Date.now() - began, 'ms');
    return new Response(sound, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=604800' } });
  } catch (e) { console.error('Clone', e.message); return Response.json({ error: 'It did not work' }, { status: 502 }); }
}
