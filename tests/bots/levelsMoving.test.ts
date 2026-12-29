import { it } from 'vitest';
import { expectHarder } from './suffer';

it('levels of bots get harder for a player who keeps moving', () => expectHarder(true));
