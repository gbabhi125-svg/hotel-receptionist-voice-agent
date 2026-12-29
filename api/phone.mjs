// Sini on a phone number from Plivo (or Vobiz, which works the same way). When someone calls, Plivo asks this address what to do, is told
// to stream the call back here, and the sound goes to and from the voice service.

import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { phoneCall } from './_phone.mjs';

export const maxDuration = 300;

// Each call gets its own pass, good for one minute, so nobody can open the audio line without calling.
const sign = (t) => createHmac('sha256', 'sini-phone:' + process.env.DEEPGRAM_API_KEY).update(String(t)).digest('hex').slice(0, 32);
const pass = () => { const t = Date.now(); return `${t}.${sign(t)}`; };
const allowed = (p) => {
  const [t, s] = String(p || '').split('.');
  const want = Buffer.from(sign(t)), got = Buffer.from(String(s || ''));
  return Math.abs(Date.now() - Number(t)) < 60000 && got.length === want.length && timingSafeEqual(got, want);
};

const VOBIZ = {
  name: 'Plivo', encoding: 'mulaw', perMs: 8, chunk: 480,
  id: (m) => m.start && m.start.streamId || m.streamId || '',
  play: (id, sound) => ({ event: 'playAudio', streamId: id, media: { contentType: 'audio/x-mulaw', sampleRate: 8000, payload: sound.toString('base64') } }),
  clear: (id) => ({ event: 'clearAudio', streamId: id }),
  mark: (id, name) => ({ event: 'checkpoint', streamId: id, name }),
  marked: (m) => m.event === 'playedStream' ? m.name : ''
};

const server = http.createServer((req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<Response><Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-mulaw;rate=8000">wss://${host}/api/phone?pass=${pass()}</Stream></Response>`);
});

new WebSocketServer({
  server, maxPayload: 128 * 1024,
  verifyClient: ({ req }) => allowed(new URL(req.url, 'http://x').searchParams.get('pass'))
}).on('connection', (phone) => phoneCall(phone, VOBIZ));

export default server;
