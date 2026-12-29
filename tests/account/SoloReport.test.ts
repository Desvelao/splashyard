import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoloReport } from '../../src/account/SoloReport';
import { ApiError } from '../../src/account/callApi';
import { FakeServer } from './fakeServer';

const STATS = { soaks: 1, targets: 0, tiles: 0, won: false };
let server: FakeServer;
let refused: number[];
let matches: number;

const report = (): SoloReport =>
  new SoloReport('one', () => {}, (error) => void refused.push((error as ApiError).status));

beforeEach(() => {
  server = new FakeServer();
  refused = [];
  matches = 0;
  server.answers['/solo/start'] = () => [200, { match: `m${++matches}`, secondsLeft: null }];
  server.answers['/solo/beat'] = () => [200, { secondsLeft: null }];
});
afterEach(() => void vi.unstubAllGlobals());

/** Lets the queue of the report work. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

describe('the report of a match alone', () => {
  it('starts again after the server has forgotten the match, but only once', async () => {
    const solo = report();
    server.answers['/solo/beat'] = () => [404, { error: 'This match does not exist.' }];
    solo.tick(31);
    await settle();
    expect(matches).toBe(2);
    expect(refused).toEqual([]);
    solo.tick(31);
    solo.tick(31);
    await settle();
    expect(matches).toBe(2);
    expect(refused).toEqual([404]);
  });

  it('tells once that the player is signed out', async () => {
    const solo = report();
    server.answers['/solo/beat'] = () => [401, { error: 'Please sign in again.' }];
    solo.pause();
    solo.resume();
    await settle();
    expect(refused).toEqual([401]);
  });

  it('tells if the result is not counted', async () => {
    const solo = report();
    server.answers['/solo/finish'] = () => [404, { error: 'This match does not exist.' }];
    expect(await solo.finish(STATS)).toBeNull();
    expect(refused).toEqual([404]);
  });

  it('stays quiet while the server does not answer', async () => {
    const solo = report();
    await settle();
    server.up = false;
    solo.pause();
    await settle();
    expect(refused).toEqual([]);
  });
});
