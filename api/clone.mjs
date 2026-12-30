// Makes one Murf voice clone from the recordings in /voice. Only while CLONE_OPEN is set. Temporary.
export const maxDuration = 60;
const MURF = 'https://api.murf.ai/v1/speech/', RAW = 'https://raw.githubusercontent.com/gbabhi125-svg/hotel-receptionist-voice-agent/main/voice/';
export async function GET(req){
  if (!process.env.CLONE_OPEN) return new Response('Closed', { status: 403 });
  const key = { 'api-key': process.env.MURF_API_KEY }, del = new URL(req.url).searchParams.get('del');
  if (del){ const out = {}; for (const u of ['voices/' + del, 'voices/delete/' + del]){ const d = await fetch(MURF + u, { method: 'DELETE', headers: key }); out[u] = d.status + ' ' + (await d.text()).slice(0, 200); if (d.ok) break; } return Response.json(out); }
  const r = await fetch(MURF + 'voices/create', { method: 'POST', headers: { ...key, 'Content-Type': 'application/json' }, body: JSON.stringify({ tag: 'vara-' + Date.now(), displayName: 'Vara', audioUrl: RAW + 'vara.mp3', consentAudioUrl: RAW + 'vara-ok.mp3' }) });
  const j = await r.json().catch(() => ({}));
  if (!j.requestId) return Response.json({ status: r.status, j });
  for (let i = 0; i < 25; i++){
    await new Promise(x => setTimeout(x, 2000));
    const s = await (await fetch(MURF + 'voice-clone-creation-status/' + j.requestId, { headers: key })).json().catch(() => ({}));
    if (s.status === 'COMPLETED' || s.status === 'FAILED') return Response.json(s);
  }
  return Response.json({ waiting: j.requestId });
}
