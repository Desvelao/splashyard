import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { expectGentle } from './gentle';

// The other half is in gentleRest.test.ts, because files run side by side.
expectGentle(WEAPON_IDS.slice(0, 4).map((id) => [id, [id]]));
