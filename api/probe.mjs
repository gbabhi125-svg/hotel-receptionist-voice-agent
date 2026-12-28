import { WebSocket } from 'ws';
import { voicePrompt } from './_receptionist.mjs';
export const maxDuration = 60;
const URL_ = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const run = (name, setup, first) => new Promise(done => {
  const t = Date.now(), log = [name], at = () => (Date.now() - t) + 'ms ', ws = new WebSocket(URL_, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
  const end = setTimeout(() => { log.push(at() + 'gave up'); ws.close(); done(log.join('\n')); }, 15000);
  ws.on('open', () => { log.push(at() + 'open'); ws.send(JSON.stringify({ setup })); });
  ws.on('unexpected-response', (q, r) => log.push(at() + 'refused ' + r.statusCode));
  ws.on('message', d => { const s = d.toString().replace(/"data":\s*"[^"]{40,}"/g, m => '"data":<' + m.length + '>').replace(/\s+/g, ' '); if (log.length < 45 && !/^\s*\{ "serverContent": \{ "modelTurn"/.test(s) || log.length < 6) log.push(at() + s.slice(0, 700)); let m; try { m = JSON.parse(d.toString()); } catch (e) { return; } if (m.setupComplete) ws.send(JSON.stringify(first)); if (m.serverContent?.turnComplete){ clearTimeout(end); setTimeout(() => { ws.close(); done(log.join('\n')); }, 500); } });
  ws.on('close', (c, w) => { log.push(at() + 'closed ' + c + ' ' + w); clearTimeout(end); done(log.join('\n')); });
  ws.on('error', e => log.push(at() + 'error ' + e.message));
});
const HOW = 'You are Sini, a warm Indian woman around thirty at the front desk of a hotel, on the phone with a guest. Natural Indian accent in English and in Hindi, relaxed and friendly, never like an announcement. When you are given lines to say, say exactly those words, once, the way a real person would on the phone, and nothing else.';
const LINES = 'Hi, good evening! Grand Horizon Hotel, this is Sini. Hmm, for tomorrow? Yes, we have a Deluxe Room, it is four thousand five hundred a night, with breakfast. Haan ji, bilkul, parking bhi free hai. Aap kitne log aa rahe hain?';
export async function GET(){
  const base = { model: 'models/gemini-live-1', generationConfig: { responseModalities: ['AUDIO'] }, systemInstruction: { parts: [{ text: 'You are a hotel receptionist. Answer in one short sentence.' }] } };
  const text = { realtimeInput: { text: 'Hello, is parking free?' } };
  const full = { ...base, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'en-in-commercial-5' } } } }, inputAudioTranscription: {}, outputAudioTranscription: {} };
  const hello = { realtimeInput: { text: '(The guest is on the line. Greet them now, warmly, with exactly these words: "Hi, good evening! Grand Horizon Hotel, this is Sini. How can I help you?")' } };
  const tools = [{ functionDeclarations: [{ name: 'end_call', behavior: 'BLOCKING', description: 'Hang up the phone. Only when the guest has just said bye or thank you and has nothing more to ask, after you have said goodbye.' }] }];
  const vad = { automaticActivityDetection: { prefixPaddingMs: 40, silenceDurationMs: 500 }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' };
  const say = (t) => ({ realtimeInput: { text: `(The guest is on the line. Greet them now, warmly, with exactly these words: "${t}")` } }), sys = (t) => ({ systemInstruction: { parts: [{ text: t }] } });
  const out = await Promise.all([run('E tools + vad, same hello', { ...full, tools, realtimeInputConfig: vad }, hello), run('F sample prompt and lines, no tools or vad', { ...full, ...sys(HOW) }, say(LINES)), run('G real call prompt, tools + vad', { ...full, ...sys(voicePrompt('Grand Horizon Hotel', 'hotel')), tools, realtimeInputConfig: vad }, hello)]);
  return new Response(out.join('\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
