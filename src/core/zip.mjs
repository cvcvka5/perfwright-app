// Reads and writes zip archives of text files.

const END = 0x06054b50,
  ENTRY = 0x02014b50,
  LARGEST = 5e6;
export const isZip = bytes => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const parts = [];
  let size = 0;
  for (const reader = stream.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > LARGEST) throw new Error('A file in this archive is too large.');
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
// Returns a Map from file name to text for the names that `wanted` accepts.
export async function readZip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    files = new Map(),
    text = new TextDecoder();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error('This zip archive is damaged.');
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== ENTRY) throw new Error('This zip archive is damaged.');
    const method = view.getUint16(at + 10, true),
      size = view.getUint32(at + 20, true),
      nameLength = view.getUint16(at + 28, true),
      start = view.getUint32(at + 42, true);
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!wanted(name)) continue;
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true),
      packed = bytes.subarray(from, from + size);
    if (method !== 0 && method !== 8) throw new Error(`${name} is packed in a way the app cannot read.`);
    files.set(name, text.decode(method ? await inflate(packed) : packed));
  }
  return files;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = bytes => (bytes.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
// Packs text files, by name, into an archive. Stored, not compressed: these files are small.
export function makeZip(files) {
  const encoder = new TextEncoder(),
    bytes = [],
    central = [];
  let at = 0;
  // little endian, each value in the number of bytes given
  const record = fields => {
    const out = new Uint8Array(fields.reduce((n, [size]) => n + size, 0));
    let i = 0;
    for (const [size, value] of fields) for (let k = 0; k < size; k++) out[i++] = (value >>> (8 * k)) & 255;
    return out;
  };
  for (const [name, text] of Object.entries(files)) {
    const file = encoder.encode(name),
      data = encoder.encode(text),
      // version, flags (names are UTF-8), method, time and date (1 January 1980), checksum, sizes, name length
      common = [
        [2, 20],
        [2, 0x800],
        [2, 0],
        [2, 0],
        [2, 33],
        [4, crc32(data)],
        [4, data.length],
        [4, data.length],
        [2, file.length],
        [2, 0],
      ],
      local = record([[4, 0x04034b50], ...common]);
    central.push(record([[4, ENTRY], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), file);
    bytes.push(local, file, data);
    at += local.length + file.length + data.length;
  }
  const count = central.length / 2,
    length = central.reduce((n, part) => n + part.length, 0),
    end = record([
      [4, END],
      [2, 0],
      [2, 0],
      [2, count],
      [2, count],
      [4, length],
      [4, at],
      [2, 0],
    ]);
  const all = [...bytes, ...central, end],
    out = new Uint8Array(all.reduce((n, part) => n + part.length, 0));
  all.reduce((i, part) => (out.set(part, i), i + part.length), 0);
  return out;
}
