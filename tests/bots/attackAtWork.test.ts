import { describe, expect, it } from 'vitest';
import type { Bot, Opponent } from '../../src/bots/Bot';
import { Competitor } from '../../src/game/Competitor';
import { STEP } from '../../src/game/GameLoop';
import { TERRITORY_CONTROL } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame } from '../helpers';

describe('a bot that sees somebody where it works', () => {
  it.each(['painting', 'just arriving'])('warns and sprays them while %s', async (when) => {
    const { world, run } = await createGame(PLAYGROUND, TERRITORY_CONTROL);
    let painter: Bot | undefined;
    for (let i = 0; i < 120 && !painter; i++) {
      run(1);
      painter = world.bots.bots.find(({ phase }) => phase === 'paint');
    }
    expect(painter).toBeDefined();
    const bot = painter!;
    const { x, y, z } = bot.position;
    const task = { goal: { x, y, z }, aimAt: { x: x + 1, y, z }, paints: true };
    const opponent: Opponent = {
      competitor: new Competitor('other', 'Other', 'toyRed', true, 'other', null),
      position: { x: x + 1.5, y, z },
      velocity: { x: 0, y: 0, z: 0 },
      attackable: true,
    };
    // As on the way there: the next step arrives at the place.
    if (when === 'just arriving') (bot as unknown as { current: string }).current = 'walk';
    const phases = new Set<string>();
    for (let i = 0; i < Math.round(3 / STEP); i++) {
      bot.step([opponent], () => true, task, false, STEP);
      phases.add(bot.phase);
    }
    expect([...phases]).toContain('warn');
    expect([...phases]).toContain('spray');
  });
});
