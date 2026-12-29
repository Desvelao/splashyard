/** The name of the game is in one place only, and what is made from it is up to date. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import app from '../app.json' with { type: 'json' };

const SKIP = /^(\.git|node_modules|test-results|playwright-report|backups|dist|dist-server|release|tls|screenshots|style-preview|\.env|server\.yaml|__pycache__)$/;
const walk = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.test(entry.name)) return [];
    const path = join(folder, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });

describe('the name', () => {
  it('is in app.json only', () => {
    const named = walk('.').filter((path) => {
      const text = readFileSync(path, 'utf8').toLowerCase();
      return text.includes(app.id) || text.includes(app.name.toLowerCase());
    });
    // README.md is made from it. The names of the PostgreSQL database are written out.
    expect(named.sort()).toEqual(['README.md', 'app.json', 'compose.postgres.yaml', 'docs/from-sources.md']);
  });

  it('is in README.md as the template and app.json make it', () => {
    const values: Record<string, string> = { APP_ID: app.id, APP_NAME: app.name, REPOSITORY: app.repository, DOCS: app.docs };
    const wanted = readFileSync('infrastructure/packages/readme.template.md', 'utf8').replace(/@([A-Z_]+)@/g, (_, key: string) => values[key]!);
    // If not: npm run readme
    expect(readFileSync('README.md', 'utf8').split('\n').slice(2).join('\n')).toBe(wanted);
  });
});
