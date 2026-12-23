// Live bench (experimental): a real board on a USB serial port, next to the simulated one.

let live = null, // the open port: { port, reader, writer, link }
  liveView = 'monitor',
  liveLog = '', // everything the board said, for the monitor
  liveOutput = '', // what the program on the board printed, from its start, to hold against the simulator
  liveNews = '', // what happened last, in words
  liveSure = false, // Save was pressed once
  liveSaving = false,
  liveFrame = 0;
const BENCH_SPEEDS = [9600, 19200, 38400, 57600, 115200, 230400],
  BENCH_ENDINGS = [
    ['\r\n', 'CR and LF'],
    ['\n', 'LF'],
    ['\r', 'CR'],
    ['', 'Nothing added'],
  ];
const serialPorts = () => navigator.serial;

function liveSay(text) {
  liveNews = text;
  drawLive();
}
function liveHeard(text) {
  liveLog = (liveLog + text).slice(-20000);
  // an Arduino is not started from here: all it says since the port opened is its run
  if (languageName() !== 'micropython') liveKeep(text);
  liveSoon();
}
const liveKeep = text => {
  if (liveOutput.length < 20000) liveOutput += text;
};
function liveSoon() {
  liveFrame ||= requestAnimationFrame(() => {
    liveFrame = 0;
    paintLive();
  });
}

async function liveConnect() {
  let port;
  try {
    port = await serialPorts().requestPort();
  } catch (e) {
    if (e.name !== 'NotFoundError') liveSay('No port could be chosen: ' + e.message); // NotFoundError: none picked
    return;
  }
  try {
    await port.open({ baudRate: +$('bbaud').value });
  } catch (e) {
    liveSay(`The port did not open. Close other programs that use it, such as Thonny or the Arduino IDE. ${e.message}`);
    return;
  }
  const open = { port, reader: port.readable.getReader(), writer: port.writable.getWriter() };
  // a framing error ends one stream and the port starts another; only a lost board ends them all
  const read = async () => {
    for (;;) {
      try {
        return await open.reader.read();
      } catch (e) {
        open.reader.releaseLock();
        if (!port.readable) throw e;
        open.reader = port.readable.getReader();
      }
    }
  };
  open.link = new SerialLink(
    { read, write: bytes => open.writer.write(bytes) },
    {
      onText: liveHeard,
      onClose: () => {
        liveLeave(open);
        liveSay('The board was disconnected.');
      },
    },
  );
  live = open;
  liveOutput = '';
  liveSay('Connected. Nothing has been sent to the board.');
}
async function liveLeave(open) {
  if (live === open) live = null;
  open.link.close();
  try {
    await open.reader.cancel();
    open.reader.releaseLock();
  } catch {}
  try {
    open.writer.releaseLock();
    await open.port.close();
  } catch {}
}

// does something with the board, and puts what went wrong into words
async function liveDo(doing, work) {
  liveSay(doing);
  try {
    liveSay(await work(live.link));
  } catch (e) {
    liveSay(e.message);
  }
}
const liveActions = {
  connect() {
    if (!live) return liveConnect();
    liveLeave(live);
    liveSay('Disconnected.');
  },
  run: () =>
    liveDo('Sending the program…', async link => {
      liveOutput = '';
      const done = link.run(doc.sketch || '', liveKeep);
      drawLive();
      const { error, stopped } = await done;
      return stopped ? 'Stopped.' : error ? 'The program stopped with an error.' : 'The program finished.';
    }),
  stop: () =>
    liveDo('Stopping…', async link => {
      await link.stop();
      return link.busy ? 'Stopping…' : 'Sent Ctrl+C.';
    }),
  save() {
    if (!liveSure) {
      liveSure = true;
      return liveSay('This replaces main.py on the board. Press again to do it.');
    }
    liveDo('Writing main.py…', async link => {
      liveSaving = true;
      drawLive();
      const size = await link.saveMain(doc.sketch || '').finally(() => (liveSaving = false));
      return `Saved main.py, ${size} bytes. It runs when the board next starts.`;
    });
  },
  monitor: () => (liveView = 'monitor'),
  compare: () => (liveView = 'compare'),
  clear() {
    liveLog = liveOutput = '';
  },
};
$('cbench').addEventListener('click', e => {
  const action = e.target.closest('[data-bench]')?.dataset.bench;
  if (!action) return;
  if (action !== 'save') liveSure = false;
  liveActions[action]();
  drawLive();
});
$('bin').addEventListener('submit', async e => {
  e.preventDefault();
  if (!live) return;
  try {
    await live.link.send($('bsend').value + BENCH_ENDINGS[$('bend').selectedIndex][0]);
    $('bsend').value = '';
  } catch (err) {
    liveSay(err.message);
  }
});

// the speed the program asks for, and the line ending its language reads
function liveDefaults() {
  const python = languageName() !== 'arduino',
    asked = +/Serial\.begin\(\s*(\d+)/.exec(doc.sketch || '')?.[1];
  $('bbaud').value = BENCH_SPEEDS.includes(asked) ? asked : python ? 115200 : 9600;
  $('bend').selectedIndex = python ? 0 : 1;
}
let liveFor = null; // the language the defaults were set for
$('bbaud').innerHTML = BENCH_SPEEDS.map(s => `<option value="${s}">${s} baud</option>`).join('');
$('bend').innerHTML = BENCH_ENDINGS.map(([, name]) => `<option>${name}</option>`).join('');

// the bench has buttons, output and a chart, so it asks for more of the window than the serial output does
const liveHeight = phone => (phone ? innerHeight * 0.72 : Math.min(540, $('stagewrap').clientHeight - 200));

function drawLive() {
  const on = codeOpen && codeSide === 'bench';
  $('cbench').hidden = !on;
  if (!on) return;
  if (!live && liveFor !== languageName()) {
    liveFor = languageName();
    liveDefaults();
  }
  const python = languageName() === 'micropython',
    link = live?.link,
    button = name => $('cbench').querySelector(`[data-bench="${name}"]`);
  $('bnone').hidden = !!serialPorts();
  button('connect').innerHTML = ic(live ? 'unplug' : 'usb') + (live ? 'Disconnect' : 'Connect');
  button('connect').disabled = !serialPorts();
  $('bbaud').disabled = !!live || !serialPorts();
  button('run').hidden = button('save').hidden = !python;
  button('run').disabled = button('save').disabled = !link || link.busy;
  button('stop').hidden = languageName() === 'arduino';
  button('stop').disabled = !link || liveSaving; // a half written file helps nobody
  button('save').innerHTML = ic('download') + (liveSure ? 'Replace main.py?' : 'Save as main.py');
  button('save').classList.toggle('danger', liveSure);
  $('bsend').disabled = $('bin').querySelector('button').disabled = !link;
  $('bnote').textContent = python
    ? 'Run sends the program and stores nothing. Save replaces main.py on the board. Libraries the program imports must already be on the board.'
    : languageName() === 'arduino'
      ? 'Sketches cannot be uploaded from here. Upload with the Arduino IDE, close its serial monitor, then connect.'
      : 'Programs cannot be sent to this board from here. The monitor shows what it prints on the port.';
  $('bstatus').textContent = liveNews;
  for (const view of ['monitor', 'compare']) button(view).classList.toggle('on', liveView === view);
  $('bserial').hidden = liveView !== 'monitor';
  $('bcompare').hidden = liveView !== 'compare';
  paintLive();
}

let liveCompared = '';
function paintLive() {
  if ($('cbench').hidden || $('code').hidden) return;
  if (liveView === 'monitor') {
    const log = $('bserial');
    if (log.textContent === liveLog) return;
    const end = log.scrollTop + log.clientHeight > log.scrollHeight - 8;
    log.textContent = liveLog;
    if (end) log.scrollTop = log.scrollHeight;
    return;
  }
  const canvas = $('bplot'),
    key = `${serialFromStart.length} ${liveOutput.length} ${liveOutput.slice(-20)} ${canvas.clientWidth}`;
  if (key === liveCompared) return;
  liveCompared = key;
  const { lines, differing, names, rows } = compareOutput(serialFromStart, liveOutput),
    both = lines.filter(line => line.same !== null).length;
  $('bsummary').textContent = !serialFromStart
    ? 'Run the program in the simulator (the Run button above) to have something to compare with.'
    : !liveOutput
      ? 'Nothing from the board yet.'
      : `${differing} of ${plural(both, 'line')} differ. Numbers within 5 % count as the same.`;
  canvas.hidden = !names.length;
  $('bkey').innerHTML = names.length ? legend(names) + '<span>Solid: board. Dashed: simulator.</span>' : '';
  if (names.length) {
    const curve = (side, i, dashed) => ({
        colour: CURVE_COLOURS[i],
        dashed,
        points: rows.map((row, x) => [x, row[side][i]]),
      }),
      curves = names.flatMap((_, i) => [curve('sim', i, true), curve('real', i, false)]),
      bands = rows.flatMap((row, x) => (row.differ ? [[x - 0.5, x + 0.5]] : []));
    drawChart(canvas, curves, { x0: 0, x1: Math.max(20, rows.length - 1), bands });
  }
  $('blines').innerHTML = lines.length
    ? '<div><b>Simulator</b><b>Board</b></div>' +
      lines
        .slice(-200)
        .map(
          line =>
            `<div class="${line.same === false ? 'differs' : ''}"><span>${esc(line.sim ?? '')}</span><span>${line.same === false ? ic('triangle-alert') : ''}${esc(line.real ?? '')}</span></div>`,
        )
        .join('')
    : '';
}
// the simulator goes on printing while the comparison is on screen
setInterval(paintLive, 500);

function openLiveBench() {
  if (!brain()) return toast('Put a board that runs a program, such as a Pico, on the design first.', true);
  openCode();
  codeSide = 'bench';
  drawCode();
}
// another project: what the last board said does not belong to it
function liveForget() {
  liveOutput = '';
  liveNews = '';
  liveSure = false;
  liveFor = null;
}
