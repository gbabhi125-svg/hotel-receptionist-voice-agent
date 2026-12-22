export const maxDuration = 60;
const T = "Sure, I can help with that. What dates are you looking at, and how many guests will be staying? We have a few rooms free this week.";
export async function GET(){
  const out = [];
  const V = { now: { model: 'flux-sienna-en', encoding: 'mp3', bit_rate: '48000', expressivity: '1' }, noexpr: { model: 'flux-sienna-en', encoding: 'mp3', bit_rate: '48000' }, pcm: { model: 'flux-sienna-en', encoding: 'linear16', container: 'none', sample_rate: '24000', expressivity: '1' }, opus: { model: 'flux-sienna-en', encoding: 'opus', expressivity: '1' } };
  for (let round = 0; round < 3; round++) for (const [k, p] of Object.entries(V)){
    const t = Date.now();
    const r = await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams(p), { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: T }) });
    const h = Date.now() - t;
    if (!r.ok){ out.push(k + ' ' + r.status + ' ' + (await r.text()).slice(0, 120)); continue; }
    let first = 0, n = 0, at6k = 0, last = 0, chunks = 0;
    for await (const c of r.body){ if (!first) first = Date.now() - t; n += c.length; chunks++; if (!at6k && n > 6000) at6k = Date.now() - t; }
    last = Date.now() - t;
    out.push(`${k} headers=${h} first=${first} at6k=${at6k} all=${last} bytes=${n} chunks=${chunks}`);
  }
  return new Response(out.join('\n'), { headers: { 'Cache-Control': 'no-store' } });
}
