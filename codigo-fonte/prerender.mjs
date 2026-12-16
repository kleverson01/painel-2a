// Gera site/2d/: fundos (base-N.webp) e manifest.json com prédios e bonecos.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const outDir = process.argv[2] || 'site/2d';
const r = await build({ entryPoints: ['src/prerender.js'], bundle: true, format: 'iife', write: false, loader: { '.woff2': 'dataurl' }, logLevel: 'warning' });
const html = `<!doctype html><html><body style="margin:0"><div id="h" style="width:400px;height:300px"></div><script>${r.outputFiles[0].text}</script></body></html>`;
const { chromium } = require('playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.error('erro:', e.message));
await p.setContent(html); await p.waitForFunction(() => window.__run);
const out = await p.evaluate(() => window.__run());
await b.close();
mkdirSync(outDir, { recursive: true });
const manifest = { ...out, bases: {} };
for (const [n, bse] of Object.entries(out.bases)) {
  writeFileSync(`${outDir}/base-${n}.webp`, Buffer.from(bse.src.split(',')[1], 'base64'));
  const { src, ...meta } = bse; manifest.bases[n] = { ...meta, file: `base-${n}.webp` };
}
writeFileSync(`${outDir}/manifest.json`, JSON.stringify(manifest));
console.log('ok', Object.keys(out.models).length, 'prédios', Object.keys(out.figures).length, 'profissões');
