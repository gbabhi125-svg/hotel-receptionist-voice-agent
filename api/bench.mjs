import { WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
export const maxDuration = 300;
const H = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { rahul: '393dd459-f8d8-4c3e-a86b-ec43a1113d0b', aarav: '39d518b7-fd0b-4676-9b8b-29d64ff31e12', man: '638efaaa-4d0c-442e-b701-3fae16aad012', preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', diya: 'd2d3584d-1b44-428e-aab1-30255d28d978' };
const ENGLISH = [['rahul', 'Hi, is there a swimming pool for kids?'], ['preeti', 'Can I get a late check-out tomorrow?'], ['man', "My name is Abhilash and my number is nine eight four five zero one two three four five."], ['aarav', "Okay, what's your cancellation policy?"], ['diya', 'I need two rooms from the thirtieth for three nights.'], ['rahul', "That's too expensive, can you give me some discount?"], ['preeti', "The shower in my room is not working, room two zero four."], ['man', "No, that's all. Thank you, bye."], ['aarav', 'Do you allow pets?'], ['diya', 'How far is it from the airport?']];
const LINES0 = [
  ['rahul', 'भैया कल के लिए एक कमरा चाहिए, दो लोग हैं, कितना लगेगा?'], ['preeti', 'अरे सुनो, AC काम नहीं कर रहा है, किसी को जल्दी भेजो ना'],
  ['aarav', 'परसों सुबह आठ बजे airport से pickup हो जाएगा क्या?'], ['man', 'Deluxe room का rate थोड़ा कम कर दो ना, तीन रात रुकना है'],
  ['diya', 'हम लोग रात को ग्यारह बजे पहुंचेंगे, check-in हो जाएगा ना?'], ['rahul', 'नाश्ता included है या अलग से पैसे देने पड़ेंगे?'],
  ['aarav', 'मेरी booking cancel करनी है, पैसे वापस कब मिलेंगे?'], ['man', 'बच्चों के लिए extra bed मिल सकता है क्या?'],
  ['rahul', 'Do you have any rooms free for the twenty-sixth, for two adults and one child?'], ['preeti', 'What time is breakfast, and is it included in the price?'] ];
let LINES = LINES0;
const CROWD = [['diya', 'मैंने उसको बोला था कि शाम को बाज़ार चलेंगे, लेकिन वो आया ही नहीं, फिर हम लोग घर चले गए और खाना खा लिया।'], ['aarav', 'Yesterday the match was so good, last over mein six maara, everybody was shouting and we stayed till the end.'], ['man', 'गाड़ी यहाँ मत लगाओ, आगे जाकर left में parking है, वहाँ जगह मिल जाएगी, जल्दी करो पीछे line लगी है।'], ['preeti', 'हाँ मम्मी, मैं पहुँच गई, ट्रेन थोड़ी late थी, अभी चाय पी रही हूँ, बाद में phone करती हूँ।']];
const TERMS = ['room', 'Deluxe Room', 'Premier Suite', 'Executive Suite', 'booking', 'check-in', 'check-out', 'breakfast', 'extra bed', 'airport pickup', 'wifi password', 'parking', 'swimming pool', 'cancel', 'refund', 'AC', 'कमरा', 'किराया', 'नाश्ता', 'खाना', 'रुकना', 'कितना', 'रात', 'कल', 'परसों', 'खाली', 'बच्चा', 'पैसे'];
const make = (v, text, speed) => new Promise((res) => {
  const pcm = []; const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: H() }), end = setTimeout(() => ws.close(), 40000);
  ws.on('message', (d, b) => { if (b) return pcm.push(d); const m = JSON.parse(d.toString());
    if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 16000, container: 'none' } }, agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'Stay silent.' }, speak: { provider: { type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] }, language: 'hi', speed } } } }));
    if (m.type === 'Error'){ console.error(m.description); ws.close(); } if (m.type === 'AgentAudioDone') ws.close(); });
  ws.on('close', () => { clearTimeout(end); const b = Buffer.concat(pcm), a = new Int16Array(b.length >> 1); for (let i = 0; i < a.length; i++) a[i] = b.readInt16LE(i * 2); res(Float32Array.from(a, x => x / 32768)); }); ws.on('error', () => {});
});
const rms = (a) => { let s = 0, n = 0; for (const x of a) if (Math.abs(x) > 0.004){ s += x * x; n++; } return Math.sqrt(s / Math.max(1, n)); };
let crowd;
const chatter = async (n, off) => { crowd ||= Promise.all(CROWD.map(([v, t]) => make(v, t, 1.1))); const c = await crowd, o = new Float32Array(n); c.forEach((a, k) => { const g = 1 / (rms(a) || 1); if (a.length) for (let i = 0; i < n; i++) o[i] += a[(i + off * 9000 + k * 21000) % a.length] * g; }); return o; };
const street = (n) => { const o = new Float32Array(n); let b = 0, p = 0; for (let i = 0; i < n; i++){ b = 0.985 * b + 0.17 * (Math.random() * 2 - 1); p = 0.6 * p + 0.4 * (Math.random() * 2 - 1); const t = i / 16000, horn = (t % 2.3) < 0.35 ? 0.5 * (Math.sin(2 * Math.PI * 420 * t) + Math.sin(2 * Math.PI * 510 * t)) : 0; o[i] = b + 0.35 * p + horn; } return o; };
const mix = (a, noise, snr) => { const n = a.length + 28800, o = Buffer.alloc(n * 2), g = noise ? rms(a) / Math.pow(10, snr / 20) / rms(noise) : 0; for (let i = 0; i < n; i++){ const s = (i >= 4800 && i - 4800 < a.length ? a[i - 4800] : 0) + (noise ? noise[i] * g : 0); o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 24000))), i * 2); } return o; };
const flux = (pcm, q) => new Promise((res) => {
  const ws = new WebSocket('wss://api.deepgram.com/v2/listen?model=flux-general-multi&encoding=linear16&sample_rate=16000' + q, { headers: H() }), done = [], got = {}; const end = setTimeout(() => ws.close(), 45000);
  ws.on('open', async () => { for (let i = 0; i < pcm.length && ws.readyState === 1; i += 2560){ ws.send(pcm.subarray(i, i + 2560)); await new Promise(r => setTimeout(r, 40)); } if (ws.readyState === 1) ws.send('{"type":"CloseStream"}'); setTimeout(() => ws.close(), 1500); });
  ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'TurnInfo' && m.transcript) got[m.turn_index] = m.transcript; if (m.type === 'TurnInfo' && m.event === 'EndOfTurn') done.push(m.turn_index); if (m.type === 'Error') got.err = m.description; });
  ws.on('unexpected-response', (r, s) => { res('REFUSED ' + s.statusCode); }); ws.on('error', () => {}); ws.on('close', () => { clearTimeout(end); res(Object.values(got).join(' / ')); });
});
const nova = async (pcm, q) => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&encoding=linear16&sample_rate=16000&channels=1' + q, { method: 'POST', headers: H(), body: pcm })).json(); return j.results?.channels[0].alternatives[0].transcript ?? JSON.stringify(j).slice(0, 120); };
const kt = TERMS.map(t => '&keyterm=' + encodeURIComponent(t)).join('');
const SETUPS = { now: p => flux(p, '&language_hint=en&language_hint=hi'), words: p => flux(p, '&language_hint=en&language_hint=hi' + kt), hindi: p => flux(p, '&language_hint=hi' + kt), free: p => flux(p, kt), nova_multi: p => nova(p, '&language=multi' + kt), nova_hi: p => nova(p, '&language=hi' + kt) };
const EARS = { flux: { type: 'deepgram', model: 'flux-general-multi', version: 'v2', language_hints: ['en', 'hi'] }, hi: { type: 'deepgram', model: 'nova-3', version: 'v1', language: 'hi', keyterms: TERMS }, multi: { type: 'deepgram', model: 'nova-3', version: 'v1', language: 'multi', keyterms: TERMS } };
// One real call: optional greeting, then the guest's audio in real time with the noise carrying on.
const live = (ear, pcm, endMs, greeting) => new Promise((res) => {
  const log = [], ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: H() }), end = setTimeout(() => ws.close(), 60000); let t0 = 0, first = 0, on = false, firstAll = 0;
  const at = () => t0 ? Date.now() - t0 - endMs : 0;
  const go = async () => { if (on) return; on = true; t0 = Date.now(); for (let i = 0, k = 0; i < pcm.length && ws.readyState === 1; i += 3200, k++){ ws.send(pcm.subarray(i, i + 3200)); const w = t0 + (k + 1) * 100 - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w)); } setTimeout(() => ws.close(), 300); };
  ws.on('message', (d, b) => { if (b){ if (!on && greeting) return go(); if (!first && t0 && !greeting){ first = 1; log.push('SPEAKS ' + at()); } return; } const m = JSON.parse(d.toString());
    if (m.type === 'Welcome'){ const st = callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', voice: 'meera', greeting }); if (EARS[ear]) st.agent.listen.provider = EARS[ear]; ws.send(JSON.stringify(st)); }
    if (m.type === 'SettingsApplied' && !greeting) go();
    if (m.type === 'UserStartedSpeaking') log.push('HEARS SPEECH ' + at()); if (m.type === 'AgentAudioDone') first = 0;
    if (m.type === 'ConversationText' && (m.role === 'user' || t0)) log.push((m.role === 'user' ? 'GUEST ' : 'SANI ') + at() + ' ' + m.content);
    if (m.type === 'Error' || m.type === 'Warning') log.push(m.type + ' ' + m.code + ' ' + m.description); });
  ws.on('error', e => log.push('ERR ' + e.message)); ws.on('close', () => { clearTimeout(end); res(log); });
});
export async function GET(req){
  LINES = new URL(req.url).searchParams.get('en') ? ENGLISH : LINES0;
  const u = new URL(req.url).searchParams, ear = u.get('ear'), out = {}, c = u.get('c') || 'quiet', cut = u.get('cut');
  await Promise.all((u.get('n') || '0,1,2,3,4,5,6,7,8,9').split(',').map(async (n) => {
    const [v, text] = LINES[+n], a = u.get('noise') ? new Float32Array(16000) : await make(v, text, +(u.get('s') || 1.5)), b = new Float32Array(a.length + 16000 * (cut ? 4 : 7)); b.set(a);
    if (u.get('noise')) b[0] = 0;
    const len = b.length + 28800, ns = c === 'quiet' ? null : c.startsWith('street') ? street(len) : await chatter(len, +n), snr = +(c.match(/\d+/) || [0])[0];
    let pcm; if (u.get('noise')){ const g = 0.08 / Math.pow(10, snr / 20) / rms(ns); pcm = Buffer.alloc(len * 2); for (let i = 0; i < len; i++) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(ns[i] * g * 24000))), i * 2); } else pcm = mix(b, ns, snr);
    out[n] = await live(ear, pcm, 300 + a.length / 16, cut ? 'Hi, good afternoon! Grand Horizon Hotel, this is Sani. We have a pool, a spa, free parking, a restaurant with veg and non-veg food, and a bar that is open till eleven at night. How can I help you today?' : undefined);
  }));
  return new Response(Object.entries(out).map(([n, l]) => '#' + n + ' ' + LINES[+n][1] + '\n   ' + l.join('\n   ')).join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
