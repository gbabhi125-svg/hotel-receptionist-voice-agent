import { WebSocket } from 'ws';
import { voicePrompt } from './_receptionist.mjs';
export const maxDuration = 90;
const URL_ = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const ASK = ['What are your room rates?', 'Is breakfast included?', 'And parking?', 'Can you do a discount?', 'What time is check-in?', 'Do you have a pool?', 'Are pets okay?', 'How much is the Deluxe with tax?', 'Is there a gym?', 'And the spa?'];
const run = (name, prompt, extra = {}) => new Promise(done => {
  const t = Date.now(), log = [name], ws = new WebSocket(URL_, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } }); let i = 0, said = '';
  const end = setTimeout(() => { log.push('time up'); ws.close(); }, 78000);
  const next = () => { if (i >= ASK.length){ clearTimeout(end); return ws.close(); } said = ''; ws.send(JSON.stringify({ realtimeInput: { text: ASK[i++] } })); };
  ws.on('open', () => ws.send(JSON.stringify({ setup: { model: 'models/gemini-live-1', generationConfig: { responseModalities: ['AUDIO'], thinkingConfig: { thinkingLevel: 'MINIMAL' }, speechConfig: { languageCode: 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'en-in-commercial-5' } } } }, systemInstruction: { parts: [{ text: prompt }] }, outputAudioTranscription: {}, ...extra } })));
  ws.on('message', d => { let m; try { m = JSON.parse(d.toString()); } catch (e) { return; } if (m.setupComplete) next(); const c = m.serverContent; if (c?.outputTranscription) said += c.outputTranscription.text; if (m.usageMetadata){ const u = m.usageMetadata, k = l => (l || []).map(x => x.modality[0] + x.tokenCount).join('+'); log.push(`${((Date.now() - t) / 1000).toFixed(1)}s in ${u.promptTokenCount} (${k(u.promptTokensDetails)}) CACHED ${u.cachedContentTokenCount ?? '-'} (${k(u.cacheTokensDetails)}) out ${u.responseTokenCount} (${k(u.responseTokensDetails)}) think ${u.thoughtsTokenCount} other ${Object.keys(u).filter(x => !/prompt|cache|response|thoughts|total/i.test(x))} | ${ASK[i - 1]} -> ${said.trim()}`); } if (c?.turnComplete) next(); });
  ws.on('close', (c, w) => { log.push('closed ' + c + ' ' + w); done(log.join('\n')); }); ws.on('error', e => log.push('error ' + e.message));
});
export async function GET(){
  const p = voicePrompt('Grand Horizon Hotel', 'hotel');
  const more = p + '\n\n' + p.slice(p.indexOf('WHAT YOU KNOW'));
  const out = await Promise.all([run('1 as it is', p), run('2 longer', more)]);
  return new Response(out.join('\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
