import { it } from 'vitest';
import { expectHarder } from './suffer';

it('levels of bots get harder for a player who stands still', () => expectHarder(false));
