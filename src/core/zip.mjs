// Reads the text files in a zip archive.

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
