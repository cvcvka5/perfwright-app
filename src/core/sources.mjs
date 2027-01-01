// The extra files of a board's program: their names, and line numbers that also say which file they are in.

// a line of the main program is its own number; the files after it, in the order of their names, start this far apart
const APART = 1000000;
const NAMES = {
  arduino: /^[A-Za-z_][\w-]{0,40}\.(h|hpp|c|cpp|ino)$/,
  python: /^[A-Za-z_]\w{0,40}\.py$/,
};
const MAIN = { arduino: 'sketch.ino', python: 'main.py' };
export const MOST_FILES = 20;
// characters in one file of a program
export const MOST_TEXT = 100000;
// files of a zip or a folder that can belong to a program
export const PROGRAM_FILE = /\.(ino|py|h|hpp|c|cpp)$/i;

export const mainName = language => MAIN[language === 'arduino' ? 'arduino' : 'python'];
export const validName = (name, language) =>
  NAMES[language === 'arduino' ? 'arduino' : 'python'].test(name) && name.toLowerCase() !== mainName(language);
const names = files => Object.keys(files || {}).sort();
// Windows and macOS see no difference between capitals and small letters in a file name
export const caseTwin = (files, name) =>
  names(files).find(other => other !== name && other.toLowerCase() === name.toLowerCase());
// Which of [name, text] pairs can be files of one program: valid names, the first of two that differ only in capitals,
// and no more than a board holds. Returns { files, left: [names not taken] }.
export function pickFiles(entries, valid) {
  const files = {},
    left = [];
  for (const [name, text] of entries)
    if (valid(name, text) && !Object.hasOwn(files, name) && !caseTwin(files, name) && names(files).length < MOST_FILES)
      files[name] = text;
    else left.push(name);
  return { files, left };
}
// the number before the first line of a file; 0 for the main program
export const lineBase = (files, name) => APART * (names(files).indexOf(name) + 1);
// { file, line } of a line number; file is undefined in the main program
export const placeOf = (line, files) => ({ file: names(files)[Math.floor(line / APART) - 1], line: line % APART });
export function lineText(line, files) {
  const at = placeOf(line, files);
  return at.file ? `line ${at.line} of ${at.file}` : `line ${at.line}`;
}
