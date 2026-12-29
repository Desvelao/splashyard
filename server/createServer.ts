import type { Server as HttpServer } from 'node:http';
import { matchMaker, Server, ServerError } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../src/net/protocol';
import { API_PATH } from '../src/net/accounts';
import type { Accounts } from './accounts/Accounts';
import { createApi, type ApiHandler } from './accounts/api';
import { ArenaRoom } from './ArenaRoom';
import type { Metrics } from './metrics';
import { isSameSite } from './origin';

/** Largest message from a browser, in bytes. A full input packet needs about 1200. */
const MAX_MESSAGE_BYTES = 4096;
const MAX_ROOMS = 20;
/** Requests to create or join rooms, by everybody together. Makes guessing codes hopeless. */
const MAX_REQUESTS = 30;
const REQUEST_WINDOW_MS = 10_000;

/** Only what private rooms need: no lists of rooms, and no joining without a code. */
const ALLOWED = ['create', 'joinById', 'reconnect'];

const originalInvoke = matchMaker.controller.invokeMethod;

export interface GameServerOptions {
  /** Delays all messages to browsers, for testing. In milliseconds. */
  latency?: number;
  maxRequests?: number;
  /** Without accounts, everybody is a guest and may play together. */
  accounts?: Accounts | null;
  /** Requests that check a password or PIN, by everybody together. */
  maxSlowCalls?: number;
  /** What listens. Without it the game server makes its own. */
  front?: HttpServer;
  metrics?: Metrics;
}

export function createGameServer({
  latency = 0,
  maxRequests = MAX_REQUESTS,
  accounts = null,
  maxSlowCalls,
  front,
  metrics,
}: GameServerOptions = {}): Server {
  ArenaRoom.accounts = accounts;
  const { controller } = matchMaker;
  controller.exposedMethods = ALLOWED;
  // An address that no website can have, so other websites cannot read any answer.
  controller.getCorsHeaders = () => ({ 'Access-Control-Allow-Origin': 'https://nobody.invalid' });

  let requests = 0;
  let windowStart = 0;
  controller.invokeMethod = async (method, roomName, options, auth) => {
    const now = Date.now();
    if (now - windowStart > REQUEST_WINDOW_MS) {
      windowStart = now;
      requests = 0;
    }
    if (++requests > maxRequests) throw new ServerError(429, 'Too many tries. Please wait a moment.');
    if (method === 'create' && matchMaker.stats.local.roomCount >= MAX_ROOMS) {
      throw new ServerError(503, 'There are too many rooms already.');
    }
    return originalInvoke.call(controller, method, roomName, options, auth);
  };

  const server = new Server({
    greet: false,
    ...(accounts && {
      express: (app: { use(path: string, handler: ApiHandler): unknown }) => {
        // Before the API, which answers everything else below its path.
        if (metrics) app.use(`${API_PATH}/metrics`, metrics.handler);
        app.use(API_PATH, createApi(accounts, { maxSlowCalls }));
      },
    }),
    transport: new WebSocketTransport({
      ...(front && { server: front }),
      maxPayload: MAX_MESSAGE_BYTES,
      beforeUpgrade: (_request, { headers }) =>
        isSameSite(headers) ? undefined : new Response('Not from this website', { status: 403 }),
    }),
  });
  server.define(ROOM_NAME, ArenaRoom);
  if (latency > 0) server.simulateLatency(latency);
  return server;
}
