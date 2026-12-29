// Temporary: does Google's other live model have her voice, and how do both measure?
import { WebSocket } from 'ws';
import { voicePrompt } from './_receptionist.mjs';
import { toPhone } from './_sound.js';
export const maxDuration = 60;
function stats(b, rate){
  const n = b.length >> 1, x = new Float32Array(n); let peak = 0, sum = 0, act = 0, over = 0, flat = 0, run = 0;
  for (let i = 0; i < n; i++){ x[i] = b.readInt16LE(i * 2) / 32768; const a = Math.abs(x[i]); peak = Math.max(peak, a); if (a > 0.8) over++; if (i && x[i] === x[i - 1] && a > 0.5){ if (++run > 1) flat++; } else run = 0; }
  const F = rate / 50; for (let i = 0; i + F < n; i += F){ let s = 0; for (let k = 0; k < F; k++) s += x[i + k] ** 2; if (s / F > 0.0004){ sum += s / F; act++; } }
  const N = 2048, bands = [[60, 180], [180, 400], [400, 1000], [1000, 2000], [2000, 3400], [3400, 8000]], p = bands.map(() => 0);
  for (let s = 0; s + N < n; s += N * 3){ for (let k = 1; k < N / 2; k++){ const f = k * rate / N, j = bands.findIndex(([a, c]) => f >= a && f < c); if (j < 0) continue; let re = 0, im = 0; for (let i = 0; i < N; i++){ const w = (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)) * x[s + i], t = 2 * Math.PI * k * i / N; re += w * Math.cos(t); im += w * Math.sin(t); } p[j] += re * re + im * im; } }
  const tot = p.reduce((a, c) => a + c, 0);
  return `${(n / rate).toFixed(1)} s, level ${(10 * Math.log10(sum / act)).toFixed(1)} dB, peak ${peak.toFixed(2)}, over 0.8: ${(100 * over / n).toFixed(3)}% , flat tops ${flat} | share of energy ` + bands.map(([a, c], i) => `${a}-${c}Hz ${(100 * p[i] / tot).toFixed(0)}%`).join(', ');
}

const run = (model, voice) => new Promise(done => { const t = Date.now(), log = [], out = [], ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent', { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } }); let said = '', first = 0, use = '';
  const end = () => { clearTimeout(stop); try { ws.close(); } catch (e) {} const b = Buffer.concat(out); const ph = toPhone()(b); done(`${model} / ${voice}: ${log.join(' ')} first sound ${first} ms | "${said.trim()}" ${use}` + (b.length > 9600 ? `\n   as made: ${stats(b, 24000)}\n   phone:   ${stats(ph, 8000)}` : '')); };
  const stop = setTimeout(end, 28000);
  ws.on('open', () => ws.send(JSON.stringify({ setup: { model: 'models/' + model, generationConfig: { responseModalities: ['AUDIO'], ...(model === 'gemini-live-1' ? { thinkingConfig: { thinkingLevel: 'MINIMAL' } } : {}), speechConfig: { languageCode: 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }, systemInstruction: { parts: [{ text: voicePrompt('Grand Horizon Hotel', 'hotel') }] }, outputAudioTranscription: {} } })));
  ws.on('message', d => { const m = JSON.parse(d.toString()); if (m.setupComplete){ log.push('accepted'); ws.send(JSON.stringify({ realtimeInput: { text: 'What are your room rates? And is parking free?' } })); } const c = m.serverContent; if (c?.outputTranscription) said += c.outputTranscription.text; for (const p of c?.modelTurn?.parts || []) if (p.inlineData){ if (!first) first = Date.now() - t; out.push(Buffer.from(p.inlineData.data, 'base64')); } if (m.usageMetadata) use = JSON.stringify([m.usageMetadata.promptTokenCount, m.usageMetadata.responseTokenCount, m.usageMetadata.thoughtsTokenCount]); if (c?.turnComplete) end(); });
  ws.on('close', (c, w) => { log.push('closed ' + c + ' ' + w); end(); }); ws.on('error', e => log.push(e.message)); });
export async function GET(req){ const q = new URL(req.url).searchParams, pairs = (q.get('m') || '').split(',').map(x => x.split(':')).filter(x => /^gemini-[\w.-]+$/.test(x[0]) && /^[\w-]+$/.test(x[1] || '')).slice(0, 4); return new Response((await Promise.all(pairs.map(p => run(...p)))).join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }); }
