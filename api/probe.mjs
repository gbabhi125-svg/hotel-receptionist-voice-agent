import { WebSocket } from 'ws';
export const maxDuration = 60;
const URL_ = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const run = (name, setup, first) => new Promise(done => {
  const t = Date.now(), log = [name], at = () => (Date.now() - t) + 'ms ', ws = new WebSocket(URL_, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
  const end = setTimeout(() => { log.push(at() + 'gave up'); ws.close(); done(log.join('\n')); }, 15000);
  ws.on('open', () => { log.push(at() + 'open'); ws.send(JSON.stringify({ setup })); });
  ws.on('unexpected-response', (q, r) => log.push(at() + 'refused ' + r.statusCode));
  ws.on('message', d => { const s = d.toString().replace(/"data":\s*"[^"]{40,}"/g, m => '"data":<' + m.length + '>').replace(/\s+/g, ' '); if (log.length < 45) log.push(at() + s.slice(0, 700)); let m; try { m = JSON.parse(d.toString()); } catch (e) { return; } if (m.setupComplete) ws.send(JSON.stringify(first)); if (m.serverContent?.turnComplete){ clearTimeout(end); setTimeout(() => { ws.close(); done(log.join('\n')); }, 500); } });
  ws.on('close', (c, w) => { log.push(at() + 'closed ' + c + ' ' + w); clearTimeout(end); done(log.join('\n')); });
  ws.on('error', e => log.push(at() + 'error ' + e.message));
});
export async function GET(){
  const base = { model: 'models/gemini-live-1', generationConfig: { responseModalities: ['AUDIO'] }, systemInstruction: { parts: [{ text: 'You are a hotel receptionist. Answer in one short sentence.' }] } };
  const text = { realtimeInput: { text: 'Hello, is parking free?' } };
  const full = { ...base, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'en-in-commercial-5' } } } }, inputAudioTranscription: {}, outputAudioTranscription: {} };
  const out = await Promise.all([run('A bare', base, text), run('B our voice', full, text)]);
  return new Response(out.join('\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
