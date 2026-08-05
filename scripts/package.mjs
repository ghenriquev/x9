import { mkdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const output = resolve(root, 'release');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const target = resolve(output, 'reprotel-daily-audit-10.1.0.zip');
const files = ['manifest.json', 'background.js', 'content.js', 'onboarding.html', 'onboarding.css', 'onboarding.js'];
const result = spawnSync('zip', ['-q', target, ...files], { cwd: root, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Pacote criado: ${target}`);
