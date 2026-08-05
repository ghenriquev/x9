import { readFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
if (manifest.manifest_version !== 3) throw new Error('A extensão deve usar Manifest V3.');
if (!manifest.permissions?.includes('identity')) throw new Error('O login da RAI exige a permissão identity.');
if (!manifest.host_permissions?.includes('https://sb.reprotel.com.br/*')) throw new Error('O envio autenticado à RAI exige host permission.');
if (manifest.host_permissions?.includes('https://calendar.google.com/*')) throw new Error('Calendar não é usado e não deve ser solicitado.');
console.log('Manifesto validado.');
