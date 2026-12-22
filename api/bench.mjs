export const maxDuration = 60;
const A = { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY };
const T = {
  en: "Sure, the Deluxe Room is four thousand five hundred rupees a night, and breakfast is included. Which dates are you looking at?",
  mix: "हाँ जी, Deluxe Room चार हज़ार पाँच सौ रुपये per night है, और breakfast included है। आपको किस date के लिए booking चाहिए?",
  hi: "जी नमस्ते, चेक-इन दोपहर बारह बजे से है। आप कितने बजे पहुँचेंगे?"
};
async function one(model, k){
  const r = await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model, encoding: 'mp3', bit_rate: '48000' }), { method: 'POST', headers: { ...A, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: T[k] }) });
  if (!r.ok) return `${model} ${k} TTS ${r.status} ${(await r.text()).slice(0, 150)}`;
  const audio = await r.arrayBuffer();
  const s = await fetch('https://api.deepgram.com/v1/listen?' + new URLSearchParams({ model: 'nova-3', language: k === 'en' ? 'en-IN' : k === 'hi' ? 'hi' : 'multi' }), { method: 'POST', headers: { ...A, 'Content-Type': 'audio/mpeg' }, body: audio });
  const d = await s.json(); const a = d.results?.channels[0].alternatives[0];
  return `${model} ${k} ${(audio.byteLength / 6000).toFixed(1)}s conf=${a?.confidence?.toFixed(3)} | ${a?.transcript}`;
}
export async function GET(){
  const jobs = [];
  for (const v of ['anjali', 'divya', 'shreya', 'pallavi', 'ritu', 'jyoti']) for (const k of Object.keys(T)) jobs.push(one(`flux-${v}-hi`, k));
  for (const v of ['priya', 'meena']) for (const k of ['en', 'mix']) jobs.push(one(`flux-${v}-en`, k));
  return new Response((await Promise.all(jobs)).join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
