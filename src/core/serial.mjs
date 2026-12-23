// Talks to a real board over a serial port: what it prints, and the MicroPython raw REPL to run and save programs.
// https://docs.micropython.org/en/latest/reference/repl.html

const BANNER = 'raw REPL; CTRL-B to exit\r\n>';
const NO_ANSWER =
  'The board did not answer. Is MicroPython on it, and no other program using the port? If not, unplug it and try again.';
const GONE = 'The board was disconnected';
const sleep = ms => new Promise(done => setTimeout(done, ms));

// bytes as a Python literal, so any file arrives as it is
export function pythonBytes(bytes) {
  const short = { 10: '\\n', 13: '\\r', 39: "\\'", 92: '\\\\' };
  let text = '';
  for (const b of bytes)
    text += short[b] ?? (b >= 32 && b < 127 ? String.fromCharCode(b) : '\\x' + b.toString(16).padStart(2, '0'));
  return `b'${text}'`;
}

// port: { read() -> { value, done }, write(bytes) }, as the reader and writer of a Web Serial port give them.
// Nothing is written until send, run, saveMain or stop is called.
export class SerialLink {
  constructor(port, { onText = () => {}, onClose = () => {}, timeout = 3000, pause = sleep } = {}) {
    Object.assign(this, { port, onText, onClose, timeout, pause });
    this.busy = false; // a run or a save is under way
    this.running = false; // our program is running on the board
    this.closed = null;
    this.inbox = null; // bytes for the protocol while it is busy; otherwise they are shown
    this.head = 0;
    this.wake = null;
    this.decoder = new TextDecoder();
    this.pump();
  }

  async pump() {
    try {
      for (;;) {
        const { value, done } = await this.port.read();
        if (done || this.closed) break;
        if (!this.inbox) this.show(value);
        else {
          for (const byte of value) this.inbox.push(byte);
          this.wake?.();
        }
      }
    } catch {
      // unplugged, or the port broke: the same for the person at the bench
    }
    this.lose();
  }

  show(bytes) {
    const text = this.decoder.decode(Uint8Array.from(bytes), { stream: true });
    if (text) this.onText(text);
  }

  lose() {
    if (this.closed) return;
    this.closed = new Error(GONE);
    this.wake?.();
    this.onClose(this.closed);
  }

  // ends the link on purpose
  close() {
    this.closed ??= new Error(GONE);
    this.wake?.();
  }

  async write(data) {
    if (this.closed) throw this.closed;
    try {
      await this.port.write(typeof data === 'string' ? new TextEncoder().encode(data) : data);
    } catch {
      this.lose();
      throw this.closed;
    }
  }

  // the next byte of the protocol; until: the time by which it must be there, or null to wait as long as it takes
  async byte(until) {
    while (this.head >= this.inbox.length) {
      if (this.closed) throw this.closed;
      this.inbox.length = this.head = 0;
      const left = until === null ? null : until - Date.now();
      if (left !== null && left <= 0) throw new Error(NO_ANSWER);
      let timer;
      await new Promise(done => {
        this.wake = done;
        if (left !== null) timer = setTimeout(done, left);
      });
      clearTimeout(timer);
      this.wake = null;
    }
    return this.inbox[this.head++];
  }

  // reads until the text has arrived. The whole wait is limited, so a board that only prints cannot hold it up.
  async expect(text) {
    const until = Date.now() + this.timeout;
    let tail = '';
    while (!tail.endsWith(text)) {
      tail = (tail + String.fromCharCode(await this.byte(until))).slice(-text.length);
      if (Date.now() > until) throw new Error(NO_ANSWER);
    }
  }

  async take(count) {
    let text = '';
    const until = Date.now() + this.timeout;
    while (text.length < count) text += String.fromCharCode(await this.byte(until));
    return text;
  }

  // everything up to the next Ctrl-D, handed on in pieces as it arrives
  async stream(onText, limit) {
    const decoder = new TextDecoder(),
      until = limit ? Date.now() + this.timeout : null;
    let piece = [];
    for (;;) {
      const byte = await this.byte(until);
      if (byte !== 4) piece.push(byte);
      if (byte === 4 || this.head >= this.inbox.length) {
        const text = decoder.decode(Uint8Array.from(piece), { stream: byte !== 4 });
        if (text) onText(text);
        piece = [];
      }
      if (byte === 4) return;
    }
  }

  async enterRaw() {
    await this.write('\r\x03\x03'); // stop whatever runs, main.py too
    await this.pause(100);
    this.inbox.length = this.head = 0;
    await this.write('\r\x01');
    await this.expect(BANNER);
  }

  // frees the pins and memory the last program held. In the raw REPL this does not start main.py.
  async softReset() {
    await this.write('\x04');
    await this.expect('soft reboot\r\n');
    await this.expect(BANNER);
  }

  async leaveRaw() {
    if (this.closed) return;
    try {
      await this.write('\r\x02');
      await this.expect('>>> ');
    } catch {
      // the board is gone or silent; whatever went wrong first is what gets reported
    }
  }

  // sends code to the raw REPL, which then runs it
  async submit(code) {
    const bytes = new TextEncoder().encode(code);
    if (this.paste !== false) {
      await this.write('\x05A\x01');
      const answer = await this.take(2);
      if (answer === 'R\x01') return this.pasteCode(bytes);
      if (answer === 'ra')
        await this.expect('>'); // firmware older than raw paste prints the banner again
      else if (answer !== 'R\x00') throw new Error(NO_ANSWER);
      this.paste = false;
    }
    for (let at = 0; at < bytes.length; at += 256) {
      await this.write(bytes.subarray(at, at + 256));
      await this.pause(10);
    }
    await this.write('\x04');
    if ((await this.take(2)) !== 'OK') throw new Error('The board did not take the program');
  }

  // raw paste: the board says how much it has room for, and asks for more with Ctrl-A
  async pasteCode(bytes) {
    const [low, high] = [...(await this.take(2))].map(c => c.charCodeAt(0)),
      step = low + high * 256;
    let room = step,
      at = 0;
    while (at < bytes.length) {
      while (!room || this.head < this.inbox.length) {
        const byte = await this.byte(Date.now() + this.timeout);
        if (byte === 1) room += step;
        else {
          if (byte === 4) await this.write('\x04');
          throw new Error('The board did not take the program');
        }
      }
      const piece = bytes.subarray(at, at + room);
      await this.write(piece);
      at += piece.length;
      room -= piece.length;
    }
    await this.write('\x04');
    await this.expect('\x04');
  }

  // after submit: the output, then the error, then the prompt
  async result(onOut) {
    let error = '';
    await this.stream(onOut, false);
    await this.stream(text => (error += text), true);
    await this.expect('>');
    return error;
  }

  // one exchange with the raw REPL at a time
  async exclusive(work) {
    if (this.closed) throw this.closed;
    if (this.busy) throw new Error('The board is busy. Stop the program first.');
    this.busy = true;
    this.stopWanted = false;
    this.inbox = [];
    this.head = 0;
    try {
      await this.enterRaw();
      await this.softReset();
      return await work();
    } finally {
      await this.leaveRaw();
      const rest = this.inbox.slice(this.head);
      this.inbox = null;
      if (rest.length) this.show(rest);
      this.busy = this.running = false;
    }
  }

  // Runs a program from memory; nothing is stored on the board. Resolves when it ends: { error, stopped }.
  run(code, onOutput = () => {}) {
    const say = text => {
      onOutput(text);
      this.onText(text);
    };
    return this.exclusive(async () => {
      await this.submit(code.replaceAll('\r\n', '\n'));
      this.running = true;
      if (this.stopWanted) await this.write('\x03');
      const error = await this.result(say);
      if (error) this.onText(error);
      return { error, stopped: this.stopWanted && /KeyboardInterrupt/.test(error) };
    });
  }

  // runs a few lines of ours, and fails with what the board says if they do
  async quietly(code) {
    await this.submit(code);
    let out = '';
    const error = await this.result(text => (out += text));
    if (error) throw new Error('The board refused: ' + error.trim().split('\n').at(-1).trim());
    return out;
  }

  // Replaces main.py, which the board runs at every start. The old one stays until the new one is complete.
  saveMain(code) {
    const bytes = new TextEncoder().encode(code.replaceAll('\r\n', '\n'));
    return this.exclusive(async () => {
      await this.quietly("f=open('main.py.new','wb')\nw=f.write");
      for (let at = 0; at < bytes.length; at += 256)
        await this.quietly(`w(${pythonBytes(bytes.subarray(at, at + 256))})`);
      await this.quietly('f.close()');
      const size = await this.quietly(
        "import os\ntry:\n os.rename('main.py.new','main.py')\nexcept OSError:\n os.remove('main.py')\n os.rename('main.py.new','main.py')\nprint(os.stat('main.py')[6])\n",
      );
      if (+size !== bytes.length) throw new Error('main.py on the board has the wrong size. Save it again.');
      return bytes.length;
    });
  }

  async stop() {
    if (!this.busy) return this.write('\r\x03');
    this.stopWanted = true;
    if (this.running) await this.write('\x03');
  }

  // text for the program that runs on the board
  send(text) {
    return this.write(text);
  }
}
