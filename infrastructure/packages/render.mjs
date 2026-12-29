/**
 * Fills the name of the app, from app.json, into everything that is installed.
 *   node infrastructure/packages/render.mjs <version> <folder>
 *   node infrastructure/packages/render.mjs readme      makes README.md, which has the name too
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [first, target] = process.argv.slice(2);
const readme = first === 'readme';
const version = readme ? undefined : first;
const app = JSON.parse(readFileSync(new URL('../../app.json', import.meta.url), 'utf8'));
if (!readme && (!target || !/^\d+\.\d+\.\d+(-[0-9a-z.-]+)?$/i.test(version ?? ''))) throw new Error('Usage: render.mjs <version, such as 1.2.3> <folder>');
// It becomes the name of files, a package, a service and an image.
if (!/^[a-z][a-z0-9-]*$/.test(app.id)) throw new Error('app.json: id may only have small letters, digits and -');

if (!/^[a-z0-9.-]+(\/[a-z0-9._-]+)+$/.test(app.registry)) throw new Error('app.json: registry has to be like ghcr.io/owner, in small letters');

const values = {
  APP_ID: app.id,
  APP_NAME: app.name,
  DESCRIPTION: app.description,
  MAINTAINER: app.maintainer,
  LICENSE: app.license,
  HOMEPAGE: app.homepage,
  REPOSITORY: app.repository,
  DOCS: app.docs,
  VERSION: version,
  // Where the image of a release is published, and where compose.yaml gets it.
  IMAGE: `${app.registry}/${app.id}`,
};
const fill = (text) =>
  text.replace(/@([A-Z_]+)@/g, (_, key) => {
    if (values[key] === undefined) throw new Error(`There is no value for @${key}@`);
    return values[key];
  });

if (readme) {
  const note = '<!-- Made from infrastructure/packages/readme.template.md and app.json: change those, then `npm run readme`. -->\n\n';
  writeFileSync(new URL('../../README.md', import.meta.url), note + fill(readFileSync(new URL('readme.template.md', import.meta.url), 'utf8')));
} else {
  mkdirSync(target, { recursive: true });
  const templates = new URL('templates/', import.meta.url);
  for (const name of readdirSync(templates)) writeFileSync(join(target, name), fill(readFileSync(new URL(name, templates), 'utf8')));
  writeFileSync(join(target, 'app.env'), `APP_ID=${app.id}\nVERSION=${version}\n`);
}
