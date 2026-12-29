import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { expectGentle } from './gentle';

expectGentle([...WEAPON_IDS.slice(4).map((id) => [id, [id]] as const), ['everything', WEAPON_IDS]]);
