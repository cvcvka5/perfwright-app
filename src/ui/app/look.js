// How the page looks: a light or dark theme and the size of its text, kept for this browser.

const LOOK_KEY = 'perfwright-look';
const LOOKS = { theme: ['dark', 'light'], text: ['normal', 'large', 'larger'] };
const look = { theme: 'dark', text: 'normal' };
try {
  const saved = JSON.parse(localStorage.getItem(LOOK_KEY));
  for (const [key, values] of Object.entries(LOOKS)) if (values.includes(saved?.[key])) look[key] = saved[key];
} catch {
  // no storage, or nothing readable in it: the usual look
}
// the stylesheet does the rest
const showLook = () => Object.assign(document.documentElement.dataset, look);
showLook();

function setLook(key, value) {
  look[key] = value;
  showLook();
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // kept until the page is closed
  }
  render();
}
$('lookbtn').onclick = () => showSettings('Appearance');
