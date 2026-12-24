import { LANGS, systemPrompt, cleanHotel } from './_receptionist.mjs';
import { isHindi } from './_words.js';

// Nidhi's brain. Takes the call so far and returns what she says next. The language model comes
// with Deepgram's Voice Agent service, so it uses the same DEEPGRAM_API_KEY as her voice.
// The page falls back to its built-in rules if this fails.

export const maxDuration = 20;

const REPLY_FUNCTION = {
  name: 'reply_to_guest',
  description: 'Say something to the guest on the phone. Must be used for every reply.',
  parameters: {
    type: 'object',
    properties: {
      words: { type: 'string', description: 'The complete reply, exactly as spoken.' },
      end_call: { type: 'boolean', description: 'True only when the call is over and this is the goodbye.' }
    },
    required: ['words', 'end_call']
  }
};

const MODELS = [
  { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.6 },
  { type: 'open_ai', model: 'gpt-4.1-mini', temperature: 0.6 }
];

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

// One turn: open a session, hand over the history, send the guest's words as text, collect the
// reply. The model answers through a function call because that arrives whole and at once; plain
// text comes one sentence at a time, paced to audio we don't use (api/tts.js does the speaking).
function askModel(key, provider, prompt, history, said, timeoutMs){
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', ['token', key]);
    ws.binaryType = 'arraybuffer';
    const parts = [];
    const t0 = Date.now(), trace = [];
    let quiet = null, over = false;
    const finish = (err, call) => {
      if (over) return;
      over = true;
      clearTimeout(limit); clearTimeout(quiet);
      try { ws.close(); } catch (e) {}
      const text = parts.join(' ').trim();
      console.log('trace', trace.join(' '), 'end@' + (Date.now() - t0));
      if (call) resolve(call);
      else text ? resolve({ words: text, end_call: false }) : reject(err || new Error('empty reply'));
    };
    const limit = setTimeout(() => finish(new Error('timeout')), timeoutMs);
    ws.onerror = (e) => finish(new Error('socket error ' + (e.message || '')));
    ws.onclose = (e) => finish(new Error('closed ' + e.code + ' ' + e.reason));
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      const m = JSON.parse(e.data);
      trace.push(m.type + (m.role ? ':' + m.role : '') + '@' + (Date.now() - t0));
      if (m.type === 'Welcome'){
        ws.send(JSON.stringify({
          type: 'Settings',
          audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 16000, container: 'none' } },
          agent: {
            context: { messages: history.map(h => ({ type: 'History', role: h.role, content: h.content })) },
            listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } },
            think: { provider, prompt, functions: [REPLY_FUNCTION] },
            speak: { provider: { type: 'deepgram', model: 'aura-2-thalia-en', version: 'v1' } }
          }
        }));
      } else if (m.type === 'SettingsApplied'){
        ws.send(JSON.stringify({ type: 'InjectUserMessage', content: said }));
      } else if (m.type === 'FunctionCallRequest'){
        const f = (m.functions || []).find(x => x.name === REPLY_FUNCTION.name);
        let a = {};
        try { a = JSON.parse(f.arguments); } catch (err) {}
        finish(new Error('bad function call'), a.words ? a : null);
      } else if (m.type === 'ConversationText' && m.role === 'assistant'){
        parts.push(m.content);
        clearTimeout(quiet);
        quiet = setTimeout(finish, 300);        // the model ignored the function; take its text
      } else if (m.type === 'AgentAudioDone'){
        finish();
      } else if (m.type === 'Error' || m.type === 'InjectionRefused'){
        finish(new Error(m.type + ' ' + (m.code || '') + ' ' + (m.description || m.message || '')));
      }
    };
  });
}

export async function POST(req){
  // Only this site's own page may use it, so strangers can't casually spend the allowance.
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== req.headers.get('host')) return json(403, { error: 'Not allowed' });

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return json(501, { error: 'DEEPGRAM_API_KEY is not configured.' });

  const body = await req.json().catch(() => ({}));
  const lang = LANGS[body.lang] ? body.lang : 'en-IN';
  const type = body.type === 'resort' ? 'resort' : 'hotel';
  const hotel = cleanHotel(body.hotel);
  const turns = (Array.isArray(body.messages) ? body.messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-30)
    .map(m => ({ role: m.role, content: m.content.slice(0, 600) }));
  if (!turns.length || turns[turns.length - 1].role !== 'user') return json(400, { error: 'Missing message' });

  const said = turns.pop().content;
  const prompt = systemPrompt(hotel, type, lang) + (lang !== 'en-IN' && lang !== 'hi-IN' ? '' : isHindi(said)
    ? '\n\nThe guest\'s latest message is in Hindi, so reply in Hindi mix, in English letters.'
    : '\n\nThe guest\'s latest message is in English, so reply only in English, with no Hindi words.');
  for (const provider of MODELS){
    const started = Date.now();
    try {
      const answer = await askModel(key, provider, prompt, turns, said, 8000);
      const reply = String(answer.words).replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim();
      console.log('Nidhi replied', provider.model, Date.now() - started, 'ms');
      if (reply) return json(200, { reply, end: answer.end_call === true });
    } catch (err){
      console.error('Nidhi model failed', provider.model, Date.now() - started, 'ms', String(err && err.message || err));
    }
  }
  return json(502, { error: 'AI reply failed' });
}
