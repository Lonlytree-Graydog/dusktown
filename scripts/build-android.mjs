// Stages the Capacitor web assets for the Android app:
//   android-web/index.html   bootstrap page that waits for the Node runtime
//   android-web/nodejs/      Node project copied into app storage at launch
//                            (standalone server + game client build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const WEB = path.join(ROOT, 'android-web');
const NODE_PROJECT = path.join(WEB, 'nodejs');

function copyEntry(from, to) {
  if (!fs.existsSync(from)) throw new Error(`missing build input: ${path.relative(ROOT, from)}`);
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const child of fs.readdirSync(from)) copyEntry(path.join(from, child), path.join(to, child));
    return;
  }
  fs.copyFileSync(from, to);
}

async function main() {
  await build({ root: ROOT, logLevel: 'warn' });

  fs.rmSync(WEB, { recursive: true, force: true });
  fs.mkdirSync(NODE_PROJECT, { recursive: true });

  for (const entry of ['index.html', 'assets', 'sounds', 'icon.svg', 'manifest.webmanifest']) {
    copyEntry(path.join(DIST, entry), path.join(NODE_PROJECT, entry));
  }

  fs.mkdirSync(path.join(NODE_PROJECT, 'server'), { recursive: true });
  fs.mkdirSync(path.join(NODE_PROJECT, 'src'), { recursive: true });
  for (const file of ['standalone.js', 'multiplayer.js', 'ws-lite.js']) {
    copyEntry(path.join(ROOT, 'server', file), path.join(NODE_PROJECT, 'server', file));
  }
  copyEntry(path.join(ROOT, 'src', 'difficulty.js'), path.join(NODE_PROJECT, 'src', 'difficulty.js'));
  fs.writeFileSync(
    path.join(NODE_PROJECT, 'package.json'),
    `${JSON.stringify({ name: 'dusktown-node-server', version: '1.0.0', private: true, type: 'module', main: 'server/standalone.js' }, null, 2)}\n`,
  );

  copyEntry(path.join(ROOT, 'scripts', 'android-bootstrap.html'), path.join(WEB, 'index.html'));

  const bytes = fs.readdirSync(NODE_PROJECT, { recursive: true })
    .reduce((sum, entry) => {
      const stat = fs.statSync(path.join(NODE_PROJECT, String(entry)));
      return stat.isFile() ? sum + stat.size : sum;
    }, 0);
  console.log(`[android] staged ${WEB} (node project ${(bytes / 1048576).toFixed(2)} MB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
