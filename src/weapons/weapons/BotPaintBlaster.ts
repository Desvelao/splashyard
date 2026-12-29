import type { WeaponConfig } from '../WeaponConfig';
import { PAINT_BLASTER } from './PaintBlaster';

/** The bots' paint blaster for territory: much slower than the player's. */
export const BOT_PAINT_BLASTER: WeaponConfig = {
  ...PAINT_BLASTER,
  id: 'bot-paint-blaster',
  name: 'Bot Paint Blaster',
  description: 'Shoots slow blobs of paint.',
  fireRate: 2,
  power: 2.2,
  projectileSpeed: 13,
  spread: 4,
};
