/** Writes the licences of all npm packages that become part of a release: node licenses.mjs > file */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { packages } = read('package-lock.json');

// What the server needs, and what the browser part imports, which the build puts into its files.
const wanted = new Set(Object.keys(read('package.json').dependencies));
for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.ts')) continue;
  const text = readFileSync(join(entry.parentPath, entry.name), 'utf8');
  for (const [, path] of text.matchAll(/(?:\bfrom|\bimport\()\s*'([@a-z][^'\s]*)'/g)) {
    if (!path.startsWith('node:')) wanted.add(path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/'));
  }
}

const folders = new Set();
/** As Node.js looks for a package: in the own folder, then in those above. */
function add(name, from, optional) {
  const places = [];
  for (let base = from; base; base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))) places.push(`${base}/`);
  const folder = [...places, ''].map((base) => `${base}node_modules/${name}`).find((path) => packages[path]);
  if (!folder && !optional) throw new Error(`${name} is not in package-lock.json`);
  if (!folder || packages[folder].optional || folders.has(folder)) return;
  folders.add(folder);
  const { dependencies = {}, peerDependencies = {} } = packages[folder];
  for (const other of Object.keys(dependencies)) add(other, folder, false);
  for (const other of Object.keys(peerDependencies)) add(other, folder, true);
}
for (const name of wanted) add(name, '', false);
// The compiled SQLite is an optional one, because there is one for each processor.
for (const name of readdirSync('node_modules/@libsql')) folders.add(`node_modules/@libsql/${name}`);
if (folders.size < 10) throw new Error('The packages were not found');
for (const folder of [...folders].sort()) {
  const { name, version, license, author, repository } = read(join(folder, 'package.json'));
  const file = readdirSync(folder).find((other) => /^(licen[cs]e|copying)/i.test(other));
  // Without a file, what the package says about itself: whose it is and where its licence can be found.
  const by = typeof author === 'string' ? author : author?.name;
  const at = typeof repository === 'string' ? repository : repository?.url;
  const about = [`(no licence text in the package)`, by && `Author: ${by}`, at && `Source: ${at}`].filter(Boolean).join('\n');
  const text = file ? readFileSync(join(folder, file), 'utf8').trim() : about;
  console.log(`${'='.repeat(80)}\n${name} ${version}\nLicence: ${typeof license === 'string' ? license : JSON.stringify(license)}\n\n${text}\n`);
}
