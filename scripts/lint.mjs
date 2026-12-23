// Finds unused and unknown names. Modules are checked one by one, the files of the page together, as they share a scope.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import globals from 'globals';
import * as core from '../src/core/index.mjs';
import { APP } from '../src/ui/app/order.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const linter = names =>
  new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: {
      files: ['**/*.mjs'],
      languageOptions: { globals: names },
      rules: {
        'no-undef': 'error',
        'no-redeclare': 'error',
        'no-dupe-keys': 'error',
        'no-unreachable': 'error',
        'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      },
    },
  });

const modules = await linter(globals.nodeBuiltin).lintFiles([
  'src/core/**/*.mjs',
  'src/ui/worker/*.mjs',
  'scripts/**/*.mjs',
  'test/**/*.mjs',
]);
const found = modules.flatMap(file =>
  file.messages.map(m => `${file.filePath.slice(root.length)}:${m.line} ${m.message}`),
);

const files = APP.map(name => ({ name, lines: fs.readFileSync(`${root}src/ui/app/${name}.js`, 'utf8').split('\n') }));
const placeOf = line => {
  for (const { name, lines } of files) {
    if (line <= lines.length) return `src/ui/app/${name}.js:${line}`;
    line -= lines.length;
  }
};
const fromBuild = Object.fromEntries(
  ['ICONS', 'CATALOG', 'SIMWASM', 'PINWALK', 'OPTWORKER', ...Object.keys(core)].map(name => [name, 'readonly']),
);
const page = files.map(file => file.lines.join('\n')).join('\n');
const [result] = await linter({ ...globals.browser, ...fromBuild }).lintText(page, { filePath: 'page.mjs' });
found.push(...result.messages.map(m => `${placeOf(m.line)} ${m.message}`));
found.push(
  ...Object.keys(core)
    .filter(name => !new RegExp(`\\b${name}\\b`).test(page))
    .map(name => `src/core/index.mjs ${name} is not used by the page`),
);

for (const line of found) console.error(line);
console.log(found.length ? `${found.length} problems` : 'No unused or unknown names');
process.exitCode = found.length ? 1 : 0;
