// Writes dist/web, the folder to put on a web server: the page, what makes it installable, and offline use.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

export function writeWeb(root, html, version) {
  const dir = root + 'dist/web/';
  fs.mkdirSync(dir, { recursive: true });
  const page = html.replace(
    '</title>',
    () =>
      '</title><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg">' +
      '<link rel="apple-touch-icon" href="icon.png"><meta name="theme-color" content="#1a1a1c">',
  );
  const manifest = {
    name: 'Perfwright',
    short_name: 'Perfwright',
    description: 'Perfboard layout studio',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#1a1a1c',
    theme_color: '#1a1a1c',
    icons: [
      { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: 'icon.png', sizes: '1024x1024', type: 'image/png' },
    ],
  };
  // a changed page gets a new cache
  const cache = `perfwright-${version}-${createHash('sha256').update(page).digest('hex').slice(0, 12)}`;
  fs.writeFileSync(dir + 'index.html', page);
  fs.writeFileSync(dir + 'manifest.webmanifest', JSON.stringify(manifest, null, 1) + '\n');
  fs.writeFileSync(
    dir + 'sw.js',
    fs.readFileSync(root + 'src/ui/sw.js', 'utf8').replace('__CACHE__', () => cache),
  );
  for (const icon of ['icon.svg', 'icon.png']) fs.copyFileSync(root + 'assets/' + icon, dir + icon);
}
