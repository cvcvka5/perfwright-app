// Writes a 3D scene as a binary glTF 2.0 file (.glb): one node for each part, in metres.

// glTF wants its colours in linear light
const linear = hex => {
  const full = hex.length === 4 ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex;
  return [1, 3, 5].map(i => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(5);
  });
};
const SHINY = new Set(['#c9d0d8', '#aab3bd', '#d3dae1', '#e7c15a', '#c99c3f', '#cfd5db', '#d98b52']);
const FLOAT = 5126,
  UINT = 5125,
  ARRAY = 34962,
  ELEMENTS = 34963;

export function glb(scene) {
  const json = {
    asset: { version: '2.0', generator: 'Perfwright' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const chunks = [],
    materials = new Map();
  let length = 0;
  const accessor = (data, target, type, componentType, extra) => {
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.byteLength, target });
    chunks.push(data);
    length += data.byteLength; // four bytes to a number, so always aligned
    const count = data.length / (type === 'VEC3' ? 3 : 1);
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count, type, ...extra });
    return json.accessors.length - 1;
  };
  const material = colour => {
    if (!materials.has(colour)) {
      const metal = SHINY.has(colour);
      materials.set(colour, json.materials.length);
      json.materials.push({
        name: colour,
        pbrMetallicRoughness: {
          baseColorFactor: [...linear(colour), 1],
          metallicFactor: metal ? 0.8 : 0,
          roughnessFactor: metal ? 0.35 : 0.65,
        },
      });
    }
    return materials.get(colour);
  };
  for (const node of scene.nodes) {
    const primitives = node.meshes.map(mesh => {
      const positions = new Float32Array(mesh.positions.length);
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      mesh.positions.forEach((v, i) => {
        positions[i] = v / 1000;
        min[i % 3] = Math.min(min[i % 3], positions[i]);
        max[i % 3] = Math.max(max[i % 3], positions[i]);
      });
      return {
        attributes: {
          POSITION: accessor(positions, ARRAY, 'VEC3', FLOAT, { min, max }),
          NORMAL: accessor(new Float32Array(mesh.normals), ARRAY, 'VEC3', FLOAT),
        },
        indices: accessor(new Uint32Array(mesh.indices), ELEMENTS, 'SCALAR', UINT),
        material: material(mesh.colour),
      };
    });
    json.scenes[0].nodes.push(json.nodes.length);
    json.nodes.push({ name: node.name, mesh: json.meshes.length });
    json.meshes.push({ name: node.name, primitives });
  }
  json.buffers.push({ byteLength: length });
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4,
    total = 12 + 8 + padded + 8 + length,
    out = new Uint8Array(total),
    view = new DataView(out.buffer);
  const words = (at, ...values) => values.forEach((v, i) => view.setUint32(at + 4 * i, v, true));
  words(0, 0x46546c67, 2, total);
  words(12, padded, 0x4e4f534a);
  out.fill(0x20, 20, 20 + padded); // JSON is padded with spaces
  out.set(text, 20);
  words(20 + padded, length, 0x004e4942);
  let at = 28 + padded;
  for (const chunk of chunks) {
    out.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), at);
    at += chunk.byteLength;
  }
  return out;
}
