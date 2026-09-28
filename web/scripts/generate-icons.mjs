/**
 * Renders the PWA PNG icons.
 *
 *   npm run icons
 *
 * Android and iOS both refuse to treat a site as an installed web app without
 * real PNG icons in the manifest, so this must run before every build.
 *
 * Drop a square image at public/icons/icon-master.png (or .jpg) to use the
 * company artwork. Without one, the SVG placeholders are rendered instead.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const iconsDir = join(here, '..', 'public', 'icons');

let sharp;
try {
  ({ default: sharp } = await import('sharp'));
} catch {
  console.error(
    '\nCould not load "sharp", so the PNG icons were not generated.\n' +
      'Run `npm install` inside the web/ folder first.\n' +
      'The app still runs without them, but phones will not offer to install it.\n'
  );
  process.exit(1);
}

await mkdir(iconsDir, { recursive: true });

const master = ['icon-master.png', 'icon-master.jpg', 'icon-master.jpeg']
  .map((name) => join(iconsDir, name))
  .find((path) => existsSync(path));

/**
 * Android crops a maskable icon to whatever shape the launcher uses, and only
 * the middle 80% is guaranteed to survive. So the artwork is inset and the gap
 * filled, rather than letting the launcher slice the edges off.
 */
async function renderMaskable(input, size) {
  const inset = Math.round(size * 0.8);
  const padding = Math.round((size - inset) / 2);

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: '#000000',
    },
  })
    .composite([
      {
        input: await sharp(input, { density: 384 }).resize(inset, inset, { fit: 'contain' }).png().toBuffer(),
        top: padding,
        left: padding,
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

if (master) {
  console.log(`  using ${master.replace(/.*[\\/]/, '')} as the source artwork`);
} else {
  console.log('  no icon-master.png found, rendering the SVG placeholders');
}

const targets = [
  // Browser tab. Small enough that a dedicated render beats downscaling 192px.
  { source: master || join(iconsDir, 'icon.svg'), out: 'icon-32.png', size: 32 },
  { source: master || join(iconsDir, 'icon.svg'), out: 'icon-192.png', size: 192 },
  { source: master || join(iconsDir, 'icon.svg'), out: 'icon-512.png', size: 512 },
  { source: master || join(iconsDir, 'icon.svg'), out: 'icon-180.png', size: 180 },
  {
    source: master || join(iconsDir, 'icon-maskable.svg'),
    out: 'icon-maskable-512.png',
    size: 512,
    // A purpose-built maskable SVG already has its own safe area.
    maskable: Boolean(master),
  },
];

for (const { source, out, size, maskable } of targets) {
  if (!existsSync(source)) {
    console.error(`Missing source icon: ${source}`);
    process.exit(1);
  }

  const png = maskable
    ? await renderMaskable(source, size)
    : await sharp(await readFile(source), { density: 384 })
        .resize(size, size)
        .png({ compressionLevel: 9 })
        .toBuffer();

  await writeFile(join(iconsDir, out), png);
  console.log(`  generated icons/${out} (${size}x${size})`);
}

// iOS looks for /apple-touch-icon.png when the manifest link is missing.
await writeFile(
  join(iconsDir, '..', 'apple-touch-icon.png'),
  await readFile(join(iconsDir, 'icon-180.png'))
);
console.log('  generated apple-touch-icon.png (180x180)');
console.log('\nIcons ready.\n');
