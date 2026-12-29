import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** A tiny website as the build makes it. Returns its folder. */
export function makeWebsite(folder: string): string {
  const web = join(folder, 'web');
  mkdirSync(join(web, 'assets'), { recursive: true });
  for (const [name, text] of [['index.html', '<p>the game</p>'], ['assets/main-1.js', 'play()'], ['sw.js', 'store()'], ['manifest.json', '{}']] as const) {
    writeFileSync(join(web, name), text);
    writeFileSync(join(web, `${name}.gz`), gzipSync(text));
  }
  writeFileSync(join(folder, 'secret.txt'), 'secret');
  return web;
}
