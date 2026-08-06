import { mkdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const output = resolve(root, 'release');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const target = resolve(output, 'reprotel-daily-audit-10.1.1.zip');
const files = [
  'manifest.json',
  'background.js',
  'content.js',
  'onboarding.html',
  'onboarding.css',
  'onboarding.js',
  'assets/icon-16.png',
  'assets/icon-32.png',
  'assets/icon-48.png',
  'assets/icon-128.png',
];
const result = spawnSync('zip', ['-q', target, ...files], { cwd: root, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Pacote criado: ${target}`);
