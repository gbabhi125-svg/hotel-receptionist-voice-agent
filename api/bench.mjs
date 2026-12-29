// Temporary: whole conversations, in writing, on different models.
import { writtenPrompt } from './_receptionist.mjs';
import { brief, check, notes } from './_facts.mjs';
import { callLanguage } from './_words.js';
export const maxDuration = 200;
const TALKS = [
  ['कल के लिए रूम चाहिए', 'कहाँ answer दूँ मैं, तो तुझे बताना है ना.', 'मेरा नाम क्यों चाहिए? पहले room बताओ.', 'अबे room बताओ, कौन कौन सा room है पहले?', 'हाँ, वो जो बोल रहे हैं वो जो', 'वही करो, ज़्यादा मत करो.', 'अबे छोटे, मैं क्या कह रहा हूँ तुझे, जो बोल रहा है उतना कर, ज़्यादा मत करो.', 'Deluxe ठीक है'],
  ['दो room बच्चों के लिए और तीन room बड़ों के लिए चाहिए.', 'दस room,', 'क्या है?', 'पहले rate बताओ', 'मुझे हज़ार room सौ बच्चे के लिए चाहिए.', 'team का मतलब क्या है?'],
  ['कितने room हैं?', 'तूने आधा answer क्यों दिया?', 'सबसे सस्ता कौन सा है?', 'इकतीस दिसंबर से दो रात', 'दो लोग', 'राहुल', 'nine eight four five zero one two three four five', 'हाँ कर दो'],
  ['I want a room', 'What rooms do you have?', 'Which one is good for a family of three?', 'Why do you need my name?', 'Okay book it for thirty first, two nights', 'Rahul, nine eight four five zero one two three four five', 'Yes']
];
const M = { g120: ['https://api.groq.com/openai/v1/chat/completions', 'openai/gpt-oss-120b', 'GROQ_API_KEY', { reasoning_effort: 'medium' }] };
export async function GET(req){
  const u = new URL(req.url).searchParams, id = u.get('m') || 'gemini-3.5-flash-lite', [url, model, key, extra] = M[id] || ['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', id, 'GEMINI_API_KEY', { reasoning_effort: u.get('think') || 'none' }], out = [];
  for (const talk of TALKS.slice(Number(u.get('from') || 0), Number(u.get('to') || 9))){
    const guest = [], her = [], history = [{ role: 'assistant', content: 'Hi, good evening! Grand Horizon Hotel, this is Sini. How can I help you?' }], log = []; let now = 'open';
    for (const heard of talk){
      now = callLanguage(heard, now); guest.push(heard);
      let said = '', ms = 0, bad = [];
      for (let go = 0; go < 2 && !said; go++){
        const told = [...notes(guest, her, 'hotel'), ...(bad.length ? ['your last try was wrong: ' + bad.join(' ') + ' Reply again, correctly'] : [])], t = Date.now();
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env[key] }, body: JSON.stringify({ model, temperature: 0.4, max_tokens: 400, ...extra, messages: [{ role: 'system', content: writtenPrompt('Grand Horizon Hotel', 'hotel', now) }, ...history, { role: 'user', content: heard + (told.length ? `\n(For you, not said by the guest: ${told.join('; ')}.)` : '') }] }) });
        const j = await r.json(); ms += Date.now() - t;
        if (!r.ok){ out.push(log); return new Response(out.map(l => l.join('\n')).join('\n\n') + '\nERROR ' + r.status + JSON.stringify(j).slice(0, 300)); }
        const parts = (j.choices[0].message.content || '').split(/(?<=[.!?।])\s+/).map(s => check(brief(s), { type: 'hotel', guest, her: [...her] }));
        bad = parts.flatMap(p => p.wrong); said = parts.filter(p => !p.wrong.length).map(p => p.text).join(' ');
        if (bad.length) log.push('   [blocked] ' + bad[0]);
      }
      log.push('G: ' + heard, `S (${ms}): ` + said); her.push(said); history.push({ role: 'user', content: heard }, { role: 'assistant', content: said || '...' });
    }
    out.push(log);
  }
  return new Response(out.map(l => l.join('\n')).join('\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
