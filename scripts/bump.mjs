// npm run bump 1.30.0 : sets the version and turns the changelog's Unreleased section into it.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)),
  next = process.argv[2],
  stop = why => {
    console.error(why);
    process.exit(1);
  };
const pkg = JSON.parse(fs.readFileSync(root + 'package.json', 'utf8')),
  num = v => v.split('.').map(Number);
if (!/^\d+\.\d+\.\d+$/.test(next || '')) stop('Usage: npm run bump 1.30.0');
const [a, b] = [num(next), num(pkg.version)],
  i = a.findIndex((n, k) => n !== b[k]);
if (i < 0 || a[i] < b[i]) stop(`${next} is not newer than ${pkg.version}.`);
const log = fs.readFileSync(root + 'CHANGELOG.md', 'utf8'),
  notes = /## \[Unreleased\]\n([\s\S]*?)(?=\n## )/.exec(log);
if (!notes?.[1].trim()) stop('Describe the changes under "## [Unreleased]" in CHANGELOG.md first.');
fs.writeFileSync(
  root + 'CHANGELOG.md',
  log.replace('## [Unreleased]\n', `## [Unreleased]\n\n## [${next}] - ${new Date().toISOString().slice(0, 10)}\n`),
);
for (const file of ['package.json', 'package-lock.json']) {
  const j = JSON.parse(fs.readFileSync(root + file, 'utf8'));
  j.version = next;
  if (j.packages?.['']) j.packages[''].version = next;
  fs.writeFileSync(root + file, JSON.stringify(j, null, 2) + '\n');
}
console.log(`Now at ${next}. Commit it as "Release ${next}".`);
