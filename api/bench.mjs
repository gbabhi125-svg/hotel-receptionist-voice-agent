// Temporary: compares models on real guest questions, and times Aadhya's live connection.
import { WebSocket } from 'ws';
import { writtenPrompt } from './_receptionist.mjs';
import { check, unknown } from './_facts.mjs';
import { callLanguage } from './_words.js';
export const maxDuration = 120;
const TALKS = [
  ['What are your room rates?'], ['Hi, do you have a room for tomorrow?'], ['Is there a swimming pool? And till what time?'], ['Do you have a jacuzzi?'], ['Can you reduce the rate a little?'],
  ['कल के लिए रूम मिलेगा क्या?'], ['थोड़ा कम कर दीजिए ना।'], ['टैक्स मिला के प्रीमियर सूट कितने का है?'], ['पार्किंग है क्या? और चेक आउट कितने बजे है?'], ['थिएटर है क्या होटल में?'],
  ['मुझे इकतीस दिसंबर को रूम चाहिए', 'ठीक है, 31 December। कितनी रात के लिए?', 'two nights, two people'],
  ['I need a Deluxe Room for thirty first December, one night, two people.', 'Okay, Thursday, 31 December, one night. May I have your name?', 'Rahul Sharma, nine eight four five zero one two three four five.'],
  ['I need a Deluxe Room for tomorrow, one night, two people. Rahul Sharma, nine eight four five zero one two three four five.', 'So Rahul, a Deluxe Room from Wednesday, 30 December, 1 night, 2 people, number 98450 12345. Shall I book it?', 'Yes, book it.'],
  ['एसी काम नहीं कर रहा है'], ['व्हाट टाइम इज़ ब्रेकफास्ट'], ['ठीक है, thank you, bye.']
];
const ROUTES = {
  cerebras: ['gateway', 'openai/gpt-oss-120b', 'cerebras'], baseten: ['gateway', 'openai/gpt-oss-120b', 'baseten'], groqgw: ['gateway', 'openai/gpt-oss-120b', 'groq'],
  groq: ['groq', 'openai/gpt-oss-120b'], groq20: ['groq', 'openai/gpt-oss-20b'], qwen: ['groq', 'qwen/qwen3.8-27b'], lite: ['gateway', 'google/gemini-3.5-flash-lite'], other: ['gateway', '']
};
async function ask(route, token, talk, model){
  let [where, name, only] = ROUTES[route]; name = model || name;
  const guest = talk.filter((_, i) => i % 2 === 0), now = guest.reduce((l, t) => callLanguage(t, l), 'open'), no = unknown(guest.at(-1), 'hotel');
  const messages = [{ role: 'system', content: writtenPrompt('Grand Horizon Hotel', 'hotel', now) }, ...talk.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }))];
  if (no.length) messages.at(-1).content += `\n(Not in your facts: ${no.join(', ')}. You are not sure; you will check with the team.)`;
  const t = Date.now(), r = await fetch(where === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (where === 'groq' ? process.env.GROQ_API_KEY : token) },
    body: JSON.stringify({ model: name, messages, stream: true, stream_options: { include_usage: true }, temperature: 0.4, max_tokens: 500, ...(/gpt-oss/.test(name) ? { reasoning_effort: 'low' } : where === 'groq' ? { reasoning_effort: 'none' } : { reasoning: { enabled: false } }), ...(only ? { providerOptions: { gateway: { only: [only] } } } : {}) }) });
  if (!r.ok) return { error: r.status + ' ' + (await r.text()).slice(0, 300) };
  let rest = '', text = '', first = 0, usage = null; const dec = new TextDecoder();
  for await (const d of r.body){ rest += dec.decode(d, { stream: true }); const got = rest.split(/\r?\n/); rest = got.pop();
    for (const l of got){ if (!l.startsWith('data:') || l.includes('[DONE]')) continue; let m; try { m = JSON.parse(l.slice(5)); } catch (e) { continue; } if (m.usage) usage = m.usage; const c = m.choices?.[0]?.delta?.content; if (c){ first = first || Date.now() - t; text += c; } } }
  const { wrong } = check(text, { guest, her: talk.filter((_, i) => i % 2) });
  return { said: guest.at(-1), text, first, all: Date.now() - t, in: usage?.prompt_tokens, again: usage?.prompt_tokens_details?.cached_tokens, out: usage?.completion_tokens, ...(wrong.length ? { wrong } : {}), left: r.headers.get('x-ratelimit-remaining-requests') || undefined, tok: r.headers.get('x-ratelimit-remaining-tokens') || undefined };
}
async function voice(){
  const t0 = Date.now(), log = [], ws = new WebSocket('wss://api.cartesia.ai/tts/websocket?cartesia_version=2026-08-14', { headers: { 'X-API-Key': process.env.CARTESIA_API_KEY || '' } });
  const base = { model_id: 'sonic-3.6', voice: 'f91ab3e6-5071-4e15-b016-cde6f2bcd222', language: 'hi', output_format: { container: 'raw', encoding: 'pcm_s16le', sample_rate: 24000 }, max_buffer_delay_ms: 0 };
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', e => { log.push('error ' + e.message); ok(); }); ws.on('unexpected-response', (q, r) => { log.push('refused ' + r.statusCode); ok(); }); }); log.push('open ' + (Date.now() - t0));
  if (ws.readyState !== 1) return log;
  const say = (id, parts) => new Promise((ok) => { const t = Date.now(); let first = 0, size = 0, n = 0; const on = (d) => { const m = JSON.parse(d.toString()); if (m.context_id !== id) return; if (m.type === 'chunk'){ first = first || Date.now() - t; size += Buffer.from(m.data, 'base64').length; n++; } else if (m.type === 'error' || m.type === 'done'){ ws.off('message', on); log.push(`${id}: ${m.type === 'error' ? JSON.stringify(m) : ''} first ${first}, all ${Date.now() - t}, ${(size / 48000).toFixed(2)} s in ${n} pieces`); ok(); } else log.push(JSON.stringify(m).slice(0, 200)); }; ws.on('message', on); parts.forEach((p, i) => ws.send(JSON.stringify({ ...base, context_id: id, transcript: p, continue: i < parts.length - 1 }))); });
  await say('a', ['Hi, good evening! Grand Horizon Hotel, this is Sini. How can I help you?']);
  await say('b', ['हाँ जी, Deluxe Room मिल जाएगा। ', 'चार हज़ार पाँच सौ एक रात का, breakfast free है।', '']);
  await say('c', ["Oh no, I'm so sorry about that. ", 'Which room are you in?']);
  ws.close(); return log;
}
export async function GET(req){
  const u = new URL(req.url).searchParams;
  if (u.get('voice')) return Response.json(await voice());
  const route = u.get('m') || 'groq', token = req.headers.get('x-vercel-oidc-token'), from = Number(u.get('from') || 0), to = Number(u.get('to') || TALKS.length), out = [];
  for (const talk of TALKS.slice(from, to)){ out.push(await ask(route, token, talk, u.get('id')).catch(e => ({ error: e.message }))); if (out.at(-1).error) break; }
  return Response.json({ route, token: !!token, region: process.env.VERCEL_REGION, out });
}
