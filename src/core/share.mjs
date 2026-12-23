// Puts a project into a link and reads it back. A link is untrusted input, like a project file.
import { parseWithOwn } from './parts.mjs';

// Where the hosted copy lives. A page opened from a file, and the desktop app, send links there.
export const SHARE_ADDRESS = 'https://cvcvka5.github.io/perfwright-app/';
// characters in the link, and bytes of the project once unpacked
export const SHARE_LIMITS = { link: 200000, text: 1000000 };
// The project sits after the #, which a browser never sends to a server. The 1 is the version of this format.
const START = '#share=';
const FORMAT = '1.';

export const isShare = hash => hash.startsWith(START);

const fail = message => {
  throw new Error(message);
};

// runs bytes through a compressor, and stops as soon as the result passes the cap
async function through(bytes, stream, cap) {
  const writer = stream.writable.getWriter();
  // a damaged input fails here and at the reader; the reader reports it
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader(),
    chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      reader.cancel().catch(() => {});
      fail('This link is too large to open');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

const toBase64 = bytes => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};
const fromBase64 = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

// the text of a project file -> the part of a link from the # on
export async function packShare(text) {
  const tooLarge = 'This project is too large for a link. Export it as a file instead.';
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > SHARE_LIMITS.text) fail(tooLarge);
  const packed = await through(bytes, new CompressionStream('gzip'), SHARE_LIMITS.text),
    link = START + FORMAT + toBase64(packed);
  return link.length > SHARE_LIMITS.link ? fail(tooLarge) : link;
}

async function unpack(hash) {
  if (hash.length > SHARE_LIMITS.link) fail('This link is too large to open');
  const data = hash.slice(START.length);
  if (!data.startsWith(FORMAT)) fail('This link was made in a way this version cannot read');
  const code = data.slice(FORMAT.length);
  try {
    if (!/^[\w-]+$/.test(code)) fail();
    const bytes = await through(fromBase64(code), new DecompressionStream('gzip'), SHARE_LIMITS.text);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (e) {
    if (/too large/.test(e?.message)) throw e;
    return fail('This link is damaged or cut off. Ask for it again.');
  }
}

// What parseWithOwn gives for a project file. Parts of the sender's own are added to the catalogue.
export async function readShare(hash, cat) {
  const text = await unpack(hash);
  try {
    return { ...parseWithOwn(text, cat), text };
  } catch (e) {
    if (e.message?.startsWith('Not a valid Perfwright project')) throw e;
    return fail('This link does not hold a Perfwright project');
  }
}

// the address a new link starts with. here: the address of the page; desktop: whether this is the desktop app
export function shareAddress(here, desktop) {
  const hosted = !desktop && /^https?:/.test(here);
  return { base: hosted ? here.replace(/[?#].*$/, '') : SHARE_ADDRESS, hosted };
}
