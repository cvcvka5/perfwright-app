// Development server: rebuilds the page when a source file changes and reloads the browser.
import fs from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)),
  port = Number(process.env.PORT) || 5173,
  wasm = root + 'sim/target/wasm32-unknown-unknown/release/perfsim.wasm';
const run = (cmd, args) =>
  spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
if (!fs.existsSync(wasm) && !run('npm', ['run', 'sim'])) process.exit(1);
let version = 0;
const build = () => {
  if (run(process.execPath, ['scripts/build.mjs'])) version++;
};
build();
let timer;
for (const dir of ['src', 'scripts'])
  fs.watch(root + dir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(build, 80);
  });
const reload = `<script>setInterval(async () => { try { const v = await (await fetch('/version')).text(); if (window.__v && v !== window.__v) location.reload(); window.__v = v; } catch {} }, 700);</script>`;
http
  .createServer((req, res) => {
    if (req.url === '/version') return res.end(String(version));
    if (req.url !== '/') {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(fs.readFileSync(root + 'dist/index.html', 'utf8') + reload);
  })
  .listen(port, '127.0.0.1', () =>
    console.log(`http://localhost:${port} (rebuilds on save; after changing sim/, run "npm run sim")`),
  );
