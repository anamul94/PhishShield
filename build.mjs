import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
const common = { bundle: true, target: 'chrome120', outdir: 'dist', logLevel: 'info' };

// Service worker is an ES module (manifest type: module); content/popup/options are classic scripts.
await build({
  ...common,
  format: 'esm',
  entryPoints: { 'background/service-worker': 'src/background/service-worker.ts' },
});
await build({
  ...common,
  format: 'iife',
  entryPoints: {
    'content/collector': 'src/content/collector.ts',
    'popup/popup': 'src/popup/popup.ts',
    'options/options': 'src/options/options.ts',
  },
});

cpSync('manifest.json', 'dist/manifest.json');
mkdirSync('dist/content', { recursive: true });
cpSync('src/content/content.css', 'dist/content/content.css');
for (const p of ['popup', 'options']) {
  for (const ext of ['html', 'css']) cpSync(`src/${p}/${p}.${ext}`, `dist/${p}/${p}.${ext}`);
}
