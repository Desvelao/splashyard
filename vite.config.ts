import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { constants, gzip } from 'node:zlib';
import { defineConfig } from 'vitest/config';
// The only place with the name.
import app from './app.json' with { type: 'json' };
import { version } from './package.json' with { type: 'json' };

/** Compresses once, as well as possible, so that the web server does not have to. */
async function compress(folder: string): Promise<void> {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await compress(path);
    else if (/\.(js|css|html|svg|json)$/.test(entry.name)) {
      await writeFile(`${path}.gz`, await promisify(gzip)(await readFile(path), { level: constants.Z_BEST_COMPRESSION }));
    }
  }
}

const MANIFEST = 'public/manifest.json';
const withName = (text: string): string => text.replaceAll('%APP_NAME%', app.name);

/** The service worker, which has to know all files of this build. */
async function createWorker(bundle: Record<string, { type: string; code?: string; source?: string | Uint8Array }>): Promise<string> {
  const hash = createHash('sha256');
  const worker = await readFile('src/pwa/sw.js', 'utf8');
  hash.update(worker);
  const names = Object.keys(bundle).sort();
  for (const name of names) hash.update(name).update(bundle[name]!.code ?? bundle[name]!.source ?? '');
  const files = names.filter((name) => name.startsWith('assets/')).map((name) => `/${name}`);
  return worker
    .replace('__PREFIX__', JSON.stringify(`${app.id}-`))
    .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
    .replace('__FILES__', JSON.stringify(files));
}

export default defineConfig(({ isSsrBuild }) => ({
  // A release gives its own, from the tag. Otherwise the one of package.json counts.
  define: { __APP_VERSION__: JSON.stringify(process.env.VERSION || version) },
  // Browser tests in e2e/ belong to Playwright, not Vitest.
  test: { include: ['tests/**/*.test.ts'] },
  build: isSsrBuild
    ? { copyPublicDir: false }
    : {
        // The engines for pictures and physics are large on purpose.
        chunkSizeWarningLimit: 4500,
        rolldownOptions: {
          output: {
            // Changes of the game do not make browsers load the engine again.
            codeSplitting: { groups: [{ name: 'engine', test: /node_modules[\\/]playcanvas/ }] },
          },
        },
      },
  plugins: [
    {
      name: 'app-name',
      transformIndexHtml: withName,
      // The build changes the copy in its folder, see below.
      configureServer: ({ middlewares }) =>
        void middlewares.use('/manifest.json', (_request, response) => {
          readFile(MANIFEST, 'utf8').then((text) => response.setHeader('Content-Type', 'application/json').end(withName(text)), () => response.writeHead(404).end());
        }),
    },
    {
      name: 'service-worker',
      apply: (_config, { command, isSsrBuild: forServer }) => command === 'build' && !forServer,
      generateBundle: {
        // After Vite has added index.html.
        order: 'post',
        async handler(_options, bundle) {
          this.emitFile({ type: 'asset', fileName: 'sw.js', source: await createWorker(bundle) });
        },
      },
    },
    {
      name: 'compress',
      apply: (_config, { command, isSsrBuild: forServer }) => command === 'build' && !forServer,
      async writeBundle({ dir = 'dist' }) {
        await writeFile(join(dir, 'manifest.json'), withName(await readFile(MANIFEST, 'utf8')));
        await compress(dir);
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      // The first ones are Vite's own. The last one contains the password of the administrator.
      deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/config/*.yaml*', '**/tls/**', '**/backups/**', '*.sqlite*', '*.password'],
    },
    // The Compose network alias the browser tests connect to.
    allowedHosts: ['devserver'],
    // The game server is reached through this one, so it needs no open port.
    proxy: {
      '/multiplayer': {
        target: process.env.GAME_SERVER ?? 'http://server:2567',
        ws: true,
        rewrite: (path) => path.replace(/^\/multiplayer/, ''),
      },
    },
  },
}));
