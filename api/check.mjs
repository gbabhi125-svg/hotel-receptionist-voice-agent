// Temporary: how fast each Gemini model answers on this key.
import { writtenPrompt } from './_receptionist.mjs';
export const maxDuration = 120;
const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
export async function GET(req){
  const q = new URL(req.url).searchParams, key = process.env.GEMINI_API_KEY, none = { headers: { 'Cache-Control': 'no-store' } };
  if (q.get('list')) return Response.json(((await (await fetch(BASE + 'models?pageSize=200', { headers: { 'x-goog-api-key': key } })).json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.slice(7)).filter(n => /flash|gemma/.test(n)), none);
  const prompt = writtenPrompt('Grand Horizon Hotel', 'hotel', 'Hindi'), out = {};
  const one = async (model, effort) => {
    const t0 = Date.now();
    try {
      const r = await fetch(BASE + 'openai/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify({ model, stream: true, temperature: 0.4, max_tokens: 250, ...(effort ? { reasoning_effort: effort } : {}), messages: [{ role: 'system', content: prompt }, { role: 'assistant', content: 'हाँ जी, मिल जाएगा। कौन सा room चाहिए?' }, { role: 'user', content: 'Deluxe room, थोड़ा कम कर दीजिए ना। (For you, not said by the guest: reply only in Hindi.)' }] }) });
      if (!r.ok) return r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 160);
      let first = 0, text = ''; const d = new TextDecoder();
      for await (const c of r.body) for (const l of d.decode(c, { stream: true }).split('\n')) if (l.startsWith('data:') && !l.includes('[DONE]')) try { const a = JSON.parse(l.slice(5)).choices?.[0]?.delta?.content; if (a){ first ||= Date.now() - t0; text += a; } } catch (e) {}
      return [first, Date.now() - t0, text.slice(0, 130)];
    } catch (e){ return e.name; }
  };
  const models = (q.get('m') || '').split(',').filter(Boolean).slice(0, 6), n = Math.min(4, +q.get('n') || 3);
  for (let i = 0; i < n; i++) await Promise.all(models.map(async (m) => { const [name, effort] = m.split(':'); (out[m] ||= []).push(await one(name, effort)); }));
  return Response.json(out, none);
}
