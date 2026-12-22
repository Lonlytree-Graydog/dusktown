// Runs the Android Gradle wrapper from the android/ directory on any shell.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID_DIR = path.join(ROOT, 'android');
const isWindows = process.platform === 'win32';
const wrapper = path.join(ANDROID_DIR, isWindows ? 'gradlew.bat' : 'gradlew');
const args = process.argv.slice(2);

const result = isWindows
  ? spawnSync(`"${wrapper}" ${args.map((arg) => `"${arg}"`).join(' ')}`, {
    cwd: ANDROID_DIR,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  })
  : spawnSync(wrapper, args, { cwd: ANDROID_DIR, stdio: 'inherit', env: process.env });

process.exit(result.status ?? 1);
