// The same phone line as /api/exotel, with Sini on Gemini Live 1. A separate address, so it can be
// tried on its own number before it takes over the main one.

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { phoneCall } from './_phone.mjs';
import { EXOTEL } from './exotel.mjs';

export const maxDuration = 300;

const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/plain'); res.end('Sini on Gemini Live is ready. Put this address in an Exotel Voicebot applet, starting with wss:// instead of https://'); });

new WebSocketServer({ server, maxPayload: 128 * 1024 }).on('connection', (phone) => phoneCall(phone, EXOTEL, true));

export default server;
