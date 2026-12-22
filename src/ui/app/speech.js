// Reads build steps aloud, for when both hands and both eyes are on the board.

const canSpeak = 'speechSynthesis' in window;
let aloud = false;
try {
  aloud = canSpeak && localStorage.getItem('perfwright-aloud') === '1';
} catch {}
const hush = () => canSpeak && speechSynthesis.cancel();
function say(text) {
  if (!aloud) return;
  hush();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'en';
  words.rate = 0.95;
  speechSynthesis.speak(words);
}
const sayStep = step => say(spoken(step));
function setAloud(on) {
  aloud = on;
  try {
    localStorage.setItem('perfwright-aloud', on ? '1' : '0');
  } catch {}
  if (on) sayStep(steps()[buildAt]);
  else hush();
}
