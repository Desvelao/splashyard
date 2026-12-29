import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { expectGentle } from './gentle';

// Bots aim at the chest, so some of their shots meet the head.
// A few kinds are enough, because these matches take long.
expectGentle([...['water-gun', 'slingshot'].map((id) => [id, [id]] as const), ['everything', WEAPON_IDS]], true);
