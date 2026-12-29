/**
 * Plays a little with an installed server.
 *   node check.mjs <address>               joins a room and signs in, with a new account if it is not there yet
 *   node check.mjs <address> known         the account has to be there already
 */
import { readFileSync } from 'node:fs';

const [base, known] = process.argv.slice(2);
const root = new URL('../../', import.meta.url);
const { id } = JSON.parse(readFileSync(new URL('app.json', root), 'utf8'));
const version = Number(/PROTOCOL_VERSION = (\d+)/.exec(readFileSync(new URL('src/net/protocol.ts', root), 'utf8'))[1]);
const game = `${base}/multiplayer`;
const origin = new URL(base).origin;
const fail = (what) => {
  throw new Error(what);
};
const post = (path, body) =>
  fetch(`${game}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) });

for (const end = Date.now() + 30_000; ; await new Promise((done) => setTimeout(done, 250))) {
  const problem = await fetch(`${game}/api/health`).then((answer) => (answer.ok ? null : answer.status), (error) => error.cause?.message ?? error.message);
  if (problem === null) break;
  if (Date.now() > end) fail(`The server does not answer: ${problem}`);
}
console.log('  the server answers');

const page = await fetch(base);
const [, script] = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text()) ?? [];
if (!script || !(await fetch(`${base}${script}`)).ok) fail('The website is not there');
for (const [file, type] of [['sw.js', 'javascript'], ['manifest.json', 'json'], ['icon-192.png', 'image/png']]) {
  const answer = await fetch(`${base}/${file}`);
  if (!answer.ok || !answer.headers.get('content-type')?.includes(type)) fail(`${file} is not there, so the game cannot be installed`);
}
if (!page.headers.get('content-security-policy')) fail('The page has no rules for scripts');
if ((await fetch(`${game}/manage/`)).status !== 404) fail('The panel can be reached through the website');
console.log('  the website is there');

const seat = await (await post(`/matchmake/create/${id}`, { version, ticket: null, name: [0, 0], look: {} })).json();
const { roomId, processId } = seat.room ?? seat;
if (!roomId || !seat.sessionId) fail(`No seat: ${JSON.stringify(seat)}`);
await new Promise((done, stop) => {
  const socket = new WebSocket(`${game.replace('http', 'ws')}/${processId}/${roomId}?sessionId=${seat.sessionId}`);
  socket.onmessage = () => (socket.close(), done());
  socket.onerror = () => stop(new Error('No connection to the room'));
  setTimeout(() => stop(new Error('The room says nothing')), 10_000).unref();
});
console.log('  a room can be opened');

const who = { user: 'checker', password: 'only for a check' };
let answer = await post('/api/sign-in', who);
if (!answer.ok && known) fail(`The account is gone: ${answer.status}`);
if (!answer.ok) answer = await post('/api/sign-up', { ...who, kind: 'regular', pin: null, name: [0, 0], look: {} });
if (!answer.ok) fail(`No account: ${answer.status} ${await answer.text()}`);
if (base.startsWith('https') !== /; Secure/.test(answer.headers.get('set-cookie'))) fail('The cookie is Secure without https, or not with it');
console.log(known ? '  the account is still there' : '  an account can be made');
