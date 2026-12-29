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

// ?old=1 is for testing the backup engine on the line, ?try=<voice> for testing a voice. &log=1 writes what a test call
// said to the server's log; real calls never do that.
new WebSocketServer({ server, maxPayload: 128 * 1024 }).on('connection', (phone, req) => phoneCall(phone, EXOTEL, !/[?&]old=1/.test(req.url) && ((req.url.match(/[?&]try=([\w-]+)/) || [])[1] || true), /[?&]try=/.test(req.url) && /[?&]log=1/.test(req.url) && (/[?&]open=1/.test(req.url) ? 'open' : 'log')));

export default server;
