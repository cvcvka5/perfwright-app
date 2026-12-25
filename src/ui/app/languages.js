// What the code editor needs to know about each language a board can run.

// the board whose program is open
let codeRef = '';
const brain = () => brainOf(doc, codeRef);
const program = () => programOf(doc, brain()?.ref ?? '') ?? '';
const paint = (tokens, kindOfWord) =>
  tokens
    .map((token, i, all) => {
      const kind = { com: 'com', str: 'str', chr: 'str', num: 'num', id: kindOfWord(token, all, i) }[token.t];
      return kind ? `<i class="${kind}">${esc(token.v)}</i>` : esc(token.v);
    })
    .join('');
const isCall = (all, i) => (all[i + 1]?.v === '(' ? 'fn' : '');

const CPP_WORDS =
    /^(if|else|for|while|do|switch|case|default|break|continue|return|const|static|volatile|struct|class|public|private|enum|typedef|sizeof|true|false|new)$/,
  CPP_TYPES =
    /^(void|int|long|short|char|byte|bool|boolean|float|double|unsigned|signed|word|String|auto|u?int(8|16|32)_t|size_t)$/;
function highlightCpp(text) {
  let pre = false;
  const tokens = MCU.scan(text, true);
  for (const token of tokens) {
    if (token.v === '\n') pre = false;
    if (token.v === '#' && token.first) pre = true;
    if (pre && !/^(ws|com|str)$/.test(token.t)) token.pre = true;
  }
  return paint(tokens, ({ v, pre: isPre }, all, i) =>
    isPre
      ? 'pre'
      : CPP_WORDS.test(v)
        ? 'kw'
        : CPP_TYPES.test(v)
          ? 'ty'
          : /^[A-Z][A-Z0-9_]+$/.test(v)
            ? 'num'
            : isCall(all, i),
  );
}
const highlightPython = text =>
  paint(MCU.scanPython(text), ({ v }, all, i) =>
    MCU.PY_KEYWORDS.test(v) ? 'kw' : /^[A-Z][A-Z0-9_]+$/.test(v) ? 'num' : isCall(all, i),
  );

// read(text): what runs, or an error with a line; Run: the class that runs it; opens: a line after which the next one goes further in
const PYTHON = {
  highlight: highlightPython,
  read: (text, language) => MCU.readPython(text, language),
  Run: () => MCU.Python,
  starter: () => exportPython(doc, cat, projectName(), brain()?.ref),
  blank: 'import time\n\nwhile True:\n    time.sleep(1)\n',
  comment: '# ',
  indent: '    ',
  opens: /[:([{]\s*(#.*)?$/,
  leaves: /^\s*(return|pass|break|continue|raise)\b/,
  file: () => 'main.py',
  says: 'print("temp:", value)',
};
const LANGUAGES = {
  arduino: {
    title: 'Arduino code',
    highlight: highlightCpp,
    read: text => MCU.compile(text),
    Run: () => MCU.Sketch,
    starter: () => exportSketch(doc, cat, projectName(), brain()?.ref),
    blank: 'void setup() {\n  \n}\n\nvoid loop() {\n  \n}\n',
    comment: '// ',
    indent: '  ',
    opens: /[{(]\s*$/,
    braces: true,
    file: () => sketchName() + '.ino',
    says: 'Serial.print("temp:")',
    memory: ({ ram }) => `, uses ${ram} of 2048 bytes for variables`,
  },
  micropython: { ...PYTHON, title: 'MicroPython code' },
  python: { ...PYTHON, title: 'Python code', file: () => sketchName() + '.py' },
};
const languageName = () => boardOf(brain()?.id)?.language;
const language = () => LANGUAGES[languageName()] || LANGUAGES.arduino;
