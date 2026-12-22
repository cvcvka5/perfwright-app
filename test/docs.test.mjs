import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('links between the documentation files work', () => {
  const root = new URL('../', import.meta.url),
    pages = [
      'README.md',
      'CONTRIBUTING.md',
      'SECURITY.md',
      'examples/README.md',
      ...fs
        .readdirSync(new URL('docs/', root))
        .filter(f => f.endsWith('.md'))
        .map(f => 'docs/' + f),
    ];
  const slug = h =>
    h
      .toLowerCase()
      .replace(/[^\w\- ]/g, '')
      .trim()
      .replace(/ /g, '-');
  for (const p of pages)
    for (const [, to] of fs.readFileSync(new URL(p, root), 'utf8').matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
      const [path, hash] = to.split('#'),
        at = path ? new URL(path, new URL(p, root)) : new URL(p, root);
      assert.ok(fs.existsSync(at), `${p} links to ${to}`);
      if (hash)
        assert.ok(
          [...fs.readFileSync(at, 'utf8').matchAll(/^#+ (.*)$/gm)].some(m => slug(m[1]) === hash),
          `${p} links to ${to}`,
        );
    }
});
