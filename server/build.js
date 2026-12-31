// Collects only the files visitors may download into dist/. Server code is never published.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'dist');
rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'public'), out, { recursive: true });
mkdirSync(join(out, 'vendor'));
cpSync(join(root, 'node_modules/htm/preact/standalone.module.js'), join(out, 'vendor/preact.js'));
cpSync(join(root, 'node_modules/qrcode-generator/dist/qrcode.mjs'), join(out, 'vendor/qr.js'));
for (const [font, styles] of Object.entries({ 'cormorant-garamond': ['500', '500-italic', '700', '700-italic'], mulish: ['400', '700'], 'great-vibes': ['400'], cinzel: ['400', '700'], 'playfair-display': ['400', '700'], 'amiri-quran': ['400'] })) {
  const from = join(root, 'node_modules/@fontsource', font), to = join(out, 'vendor/fonts', font);
  for (const s of styles) cpSync(join(from, s + '.css'), join(to, s + '.css'));
  cpSync(join(from, 'files'), join(to, 'files'), { recursive: true });
}
console.log('Site files are ready in dist/');
