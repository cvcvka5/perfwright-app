// The protocol of the live bench, against a port that replays recorded sessions.
// The replies of the raw REPL (entering it, output, errors, files) were recorded from MicroPython 1.29, the WebAssembly
// port. The soft reboot and raw paste bytes are as the MicroPython documentation and tools/pyboard.py give them:
// https://docs.micropython.org/en/latest/reference/repl.html. None of this was recorded from a real Pico.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SerialLink, pythonBytes } from '../src/core/serial.mjs';

const BANNER = 'raw REPL; CTRL-B to exit\r\n>';
const latin = text => Uint8Array.from(Buffer.from(text, 'latin1'));
const utf = text => new TextEncoder().encode(text);

// A port that answers from a script: when what was written ends with `on`, the chunks of `say` arrive.
function fakePort(script = []) {
  const chunks = [],
    steps = [...script];
  let wake = null,
    written = '';
  const port = {
    written: () => written,
    say(...parts) {
      chunks.push(...parts.map(p => ({ value: latin(p), done: false })));
      wake?.();
    },
    unplug(error) {
      chunks.push(error ? { error } : { done: true });
      wake?.();
    },
    async read() {
      while (!chunks.length) await new Promise(done => (wake = done));
      const next = chunks.shift();
      if (next.error) throw next.error;
      return next;
    },
    async write(bytes) {
      written += Buffer.from(bytes).toString('latin1');
      while (steps.length && written.endsWith(steps[0].on)) {
        const { say, unplug } = steps.shift();
        if (say) port.say(...say);
        if (unplug) port.unplug();
      }
    },
    left: () => steps.length,
  };
  return port;
}
const open = (port, options = {}) => {
  const seen = { text: '', closed: null };
  const link = new SerialLink(port, {
    onText: text => (seen.text += text),
    onClose: error => (seen.closed = error),
    pause: async () => {},
    timeout: 50,
    ...options,
  });
  return { link, seen };
};
const settle = () => new Promise(done => setTimeout(done, 5));

const enter = [
  { on: '\r\x01', say: ['\r\n>>> \r\n', 'raw REPL; CTRL-', 'B to exit\r\n>'] },
  { on: '\x04', say: ['OK\r\nMPY: soft reboot\r\n', BANNER] },
];
const leave = { on: '\r\x02', say: ['\r\nMicroPython v1.29.0\r\n>>> '] };
const noPaste = { on: '\x05A\x01', say: ['R\x00'] };

test('nothing is written to the board until something is asked for', async () => {
  const port = fakePort(),
    { link, seen } = open(port);
  port.say('boot\r\n', '>>> ');
  await settle();
  assert.equal(port.written(), '');
  assert.equal(seen.text, 'boot\r\n>>> ');
  link.close();
});

test('the monitor puts a character split over two chunks together', async () => {
  const port = fakePort(),
    { link, seen } = open(port),
    bytes = Buffer.from('21 °C\n').toString('latin1');
  port.say(bytes.slice(0, 4), bytes.slice(4));
  await settle();
  assert.equal(seen.text, '21 °C\n');
  link.close();
});

test('running a program: raw REPL, soft reboot, output as it comes, and back to the prompt', async () => {
  const port = fakePort([
      ...enter,
      noPaste,
      { on: 'print(1+1)\n\x04', say: ['O', 'K2\r', '\n', '\x04', '\x04>'] },
      leave,
    ]),
    { link, seen } = open(port);
  let out = '';
  const result = await link.run('print(1+1)\r\n', text => (out += text));
  assert.deepEqual(result, { error: '', stopped: false });
  assert.equal(out, '2\r\n');
  assert.equal(seen.text, '2\r\n', 'the protocol itself is not shown');
  assert.equal(port.left(), 0);
  assert.ok(port.written().startsWith('\r\x03\x03'), 'a running main.py is interrupted first');
  assert.equal(link.busy, false);
  link.close();
});

test('an error of the program comes back with its text', async () => {
  const trace =
      'Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nZeroDivisionError: divide by zero\r\n',
    port = fakePort([...enter, noPaste, { on: 'print(1/0)\x04', say: ['OK\x04' + trace, '\x04>'] }, leave]),
    { link, seen } = open(port);
  const { error, stopped } = await link.run('print(1/0)');
  assert.equal(error, trace);
  assert.equal(stopped, false);
  assert.match(seen.text, /ZeroDivisionError/);
  link.close();
});

test('raw paste mode sends no more than the board has room for', async () => {
  // the board offers 8 bytes at a time
  const code = 'print("abcdefghij")\n',
    port = fakePort([
      ...enter,
      { on: '\x05A\x01', say: ['R', '\x01\x08', '\x00'] },
      { on: code.slice(0, 8), say: ['\x01'] },
      { on: code.slice(0, 16), say: ['\x01'] },
      { on: code + '\x04', say: ['\x04', 'abcdefghij\r\n\x04\x04>'] },
      leave,
    ]),
    { link } = open(port);
  let out = '';
  assert.equal((await link.run(code, text => (out += text))).error, '');
  assert.equal(out, 'abcdefghij\r\n');
  assert.equal(port.left(), 0);
  link.close();
});

test('raw paste: a board that gives up, and old firmware without it', async () => {
  const given = fakePort([...enter, { on: '\x05A\x01', say: ['R\x01\x80\x00\x04'] }, leave]),
    one = open(given);
  await assert.rejects(one.link.run('x = 1'), /did not take the program/);
  assert.match(given.written(), /\x04/);
  one.link.close();

  const old = fakePort([
      ...enter,
      { on: '\x05A\x01', say: ['ra', 'w REPL; CTRL-B to exit\r\n>'] },
      { on: 'x = 1\x04', say: ['OK\x04\x04>'] },
      leave,
    ]),
    two = open(old);
  assert.deepEqual(await two.link.run('x = 1'), { error: '', stopped: false });
  two.link.close();
});

test('Stop interrupts the program with Ctrl-C', async () => {
  const port = fakePort([
      ...enter,
      noPaste,
      { on: 'pass\x04', say: ['OKtick\r\n'] },
      { on: '\x03', say: ['\x04Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n\x04>'] },
      leave,
    ]),
    { link, seen } = open(port);
  const running = link.run('while True:\n    pass');
  // a program may be silent for longer than the time the protocol waits
  await new Promise(done => setTimeout(done, 120));
  assert.equal(link.running, true);
  await assert.rejects(link.run('x'), /busy/);
  await link.stop();
  assert.equal((await running).stopped, true);
  assert.match(seen.text, /^tick/);
  assert.equal(link.running, false);
  link.close();
});

test('Stop before the program is sent means it does not start', async () => {
  const port = fakePort([
      ...enter,
      noPaste,
      { on: 'x = 1\x04', say: ['OK'] },
      { on: '\x03', say: ['\x04KeyboardInterrupt: \r\n\x04>'] },
      leave,
    ]),
    { link } = open(port);
  const running = link.run('x = 1');
  await link.stop();
  assert.equal((await running).stopped, true);
  link.close();
});

test('Stop with nothing of ours running interrupts what the board runs by itself', async () => {
  const port = fakePort(),
    { link } = open(port);
  await link.stop();
  assert.equal(port.written(), '\r\x03');
  link.close();
});

test('text for the program is sent as it is', async () => {
  const port = fakePort(),
    { link } = open(port);
  await link.send('ü 5\r\n');
  assert.deepEqual(latin(port.written()), utf('ü 5\r\n'));
  link.close();
});

test('a board that does not answer gets a plain message and the link can be used again', async () => {
  const port = fakePort(),
    { link } = open(port);
  await assert.rejects(link.run('x = 1'), /did not answer/);
  assert.equal(link.busy, false);
  link.close();
});

test('a board that only ever prints does not keep the protocol waiting', async () => {
  const port = fakePort(),
    { link } = open(port);
  const chatter = setInterval(() => port.say('spam\r\n'), 5);
  await assert.rejects(link.run('x = 1'), /did not answer/);
  clearInterval(chatter);
  link.close();
});

test('unplugging ends what was running and says so once', async () => {
  for (const error of [undefined, new Error('The device has been lost.')]) {
    const port = fakePort([...enter, noPaste, { on: 'pass\x04', say: ['OK'] }]),
      { link, seen } = open(port);
    const running = link.run('while True:\n    pass');
    await settle();
    port.unplug(error);
    await assert.rejects(running, /disconnected/);
    assert.match(seen.closed.message, /disconnected/);
    await assert.rejects(link.run('x'), /disconnected/);
    await assert.rejects(link.send('x'), /disconnected/);
  }
});

test('a write that fails counts as a disconnect', async () => {
  const port = fakePort(),
    { link, seen } = open(port);
  port.write = async () => {
    throw new Error('gone');
  };
  await assert.rejects(link.send('x'), /disconnected/);
  assert.ok(seen.closed);
});

test('closing the link on purpose is not reported as a disconnect', async () => {
  const port = fakePort(),
    { link, seen } = open(port);
  link.close();
  port.unplug();
  await settle();
  assert.equal(seen.closed, null);
});

test('saving writes main.py through a second file, and checks its size', async () => {
  const code = "print('hi')\n",
    port = fakePort([
      ...enter,
      noPaste,
      { on: "f=open('main.py.new','wb')\nw=f.write\x04", say: ['OK\x04\x04>'] },
      { on: "w(b'print(\\'hi\\')\\n')\x04", say: ['OK\x04\x04>'] },
      { on: 'f.close()\x04', say: ['OK\x04\x04>'] },
      { on: "print(os.stat('main.py')[6])\n\x04", say: ['OK12\r\n\x04\x04>'] },
      leave,
    ]),
    { link, seen } = open(port);
  assert.equal(await link.saveMain(code), 12);
  assert.equal(port.left(), 0);
  assert.equal(seen.text, '');
  link.close();
});

test('a save that the board refuses is reported, not taken for done', async () => {
  const port = fakePort([
      ...enter,
      noPaste,
      { on: 'w=f.write\x04', say: ['OK\x04Traceback:\r\nOSError: 28\r\n\x04>'] },
      leave,
    ]),
    { link } = open(port);
  await assert.rejects(link.saveMain('x = 1'), /OSError: 28/);
  link.close();
});

test('any byte can be written as Python bytes', () => {
  assert.equal(pythonBytes(utf("a'\\\n\r\t\0ü")), "b'a\\'\\\\\\n\\r\\x09\\x00\\xc3\\xbc'");
});
