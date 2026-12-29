/** Stops the build if the files for browsers have grown much: node infrastructure/budget.mjs */
import { readdirSync, statSync } from 'node:fs';

/** Compressed, in kilobytes. The physics engine loads behind the menu, so it counts on its own. */
const BUDGETS = [
  ['before the menu', (name) => /^(index|start|engine|es)-.*\.(js|css)\.gz$/.test(name), 800],
  ['physics engine', (name) => /^rapier-.*\.js\.gz$/.test(name), 1800],
];
const files = readdirSync('dist/assets');
for (const [what, counts, most] of BUDGETS) {
  const found = files.filter(counts);
  const size = Math.round(found.reduce((sum, name) => sum + statSync(`dist/assets/${name}`).size, 0) / 1000);
  console.log(`Size ${what}: ${size} kB of ${most} kB`);
  if (found.length === 0 || size > most) process.exitCode = 1;
}
