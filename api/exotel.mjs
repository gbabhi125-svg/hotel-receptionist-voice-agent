// Sini on a phone number from Exotel, including its free trial number. In Exotel, a call flow with a
// Voicebot applet points at wss://<this site>/api/exotel.

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { phoneCall } from './_phone.mjs';

export const maxDuration = 300;

const EXOTEL = {
  name: 'Exotel', encoding: 'linear16', perMs: 16, chunk: 3200, padTail: true,
  id: (m) => m.stream_sid || m.start && m.start.stream_sid || '',
  play: (id, sound) => ({ event: 'media', stream_sid: id, media: { payload: sound.toString('base64') } }),
  clear: (id) => ({ event: 'clear', stream_sid: id }),
  mark: (id, name) => ({ event: 'mark', stream_sid: id, mark: { name } }),
  marked: (m) => m.event === 'mark' && m.mark ? m.mark.name : ''
};

const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/plain'); res.end('Sini is ready. Put this address in an Exotel Voicebot applet, starting with wss:// instead of https://'); });

new WebSocketServer({ server, maxPayload: 128 * 1024 }).on('connection', (phone, req) => {
  // ?try=<voice> is for testing a new voice on the line; "1" means the usual new one.
  const [, voice] = /[?&]try=([\w-]+)/.exec(req.url) || [];
  phoneCall(phone, EXOTEL, voice === '1' || voice);
});

export default server;
