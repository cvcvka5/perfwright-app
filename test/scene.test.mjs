// The 3D view: solids in millimetres, the camera that looks at them, and the .glb they are saved as.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, bodyRect, canStand, newDoc, partDef, PITCH } from '../src/core/doc.mjs';
import { BOARD_MM, buildScene, partNode } from '../src/core/scene.mjs';
import { glb } from '../src/core/gltf.mjs';
import { cat, gen } from './helpers.mjs';

const points = node =>
  node.meshes.flatMap(m =>
    Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions.slice(3 * i, 3 * i + 3)),
  );
const range = (list, axis) => {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of list) {
    if (p[axis] < lo) lo = p[axis];
    if (p[axis] > hi) hi = p[axis];
  }
  return [lo, hi];
};

// every triangle turns anticlockwise seen from the side its normals point to
function checkMesh(mesh, what) {
  const { positions: p, normals: n, indices } = mesh;
  assert.equal(p.length, n.length, what);
  assert.ok(indices.length && indices.length % 3 === 0, what);
  assert.ok(p.every(Number.isFinite) && n.every(Number.isFinite), what + ' finite');
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => p.slice(3 * indices[i + k], 3 * indices[i + k] + 3));
    const u = b.map((v, k) => v - a[k]),
      v = c.map((x, k) => x - a[k]);
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const mean = [0, 1, 2].map(k => indices.slice(i, i + 3).reduce((s, j) => s + n[3 * j + k], 0));
    const dot = face.reduce((s, f, k) => s + f * mean[k], 0);
    assert.ok(Math.hypot(...face) < 1e-9 || dot > 0, `${what}: triangle ${i / 3} faces inward`);
  }
}

test('every catalogue part is a solid inside its stated size, at every turn and standing', () => {
  for (const def of cat.parts)
    for (const up of canStand(def) ? [false, true] : [false])
      for (const rot of [0, 1, 2, 3]) {
        const part = { ref: 'X1', id: def.id, x: 20, y: 20, rot, ...(up ? { up } : {}) };
        const what = `${def.id} rot ${rot}${up ? ' standing' : ''}`;
        const node = partNode(part, cat);
        const solid = node.meshes.filter(m => m.role === 'body');
        assert.ok(solid.length, what + ' has a body');
        const box = bodyRect(part, cat),
          tall = partDef(part, cat).g.h,
          all = points({ meshes: solid });
        const [x0, x1] = range(all, 0),
          [y0, y1] = range(all, 1),
          [z0, z1] = range(all, 2);
        assert.ok(x0 >= box.x0 * PITCH - 1e-6 && x1 <= box.x1 * PITCH + 1e-6, `${what} x ${x0}..${x1}`);
        assert.ok(z0 >= box.y0 * PITCH - 1e-6 && z1 <= box.y1 * PITCH + 1e-6, `${what} z ${z0}..${z1}`);
        assert.ok(y0 >= -1e-6 && y1 <= tall + 1e-6, `${what} y ${y0}..${y1} of ${tall}`);
        assert.ok(y1 > tall * 0.95, `${what} is drawn as tall as the height check says: ${y1} of ${tall}`);
        assert.ok(x1 - x0 > 0.5 && z1 - z0 > 0.5, what + ' is not flat');
        if (rot === 0 && !up) for (const m of node.meshes) checkMesh(m, what);
      }
});

test('parts are recognisable: resistor bands, LED colour, a DIP with its pin 1 mark', () => {
  const colours = (id, value) =>
    new Set(partNode({ ref: 'X1', id, x: 0, y: 0, rot: 0, value }, cat).meshes.map(m => m.colour));
  assert.ok(colours('res-quarter', '4k7').has('#f2d22e')); // yellow
  assert.ok(colours('res-quarter', '4k7').has('#8a4cc2')); // violet
  assert.ok(colours('led-5mm', 'green').has('#2fbf63'));
  const dip = partNode({ ref: 'U1', id: 'ne555', x: 5, y: 5, rot: 0 }, cat);
  const dot = points({ meshes: dip.meshes.filter(m => m.colour === '#f2c14e') });
  assert.ok(dot.length, 'pin 1 dot');
  assert.ok(range(dot, 0)[1] < (5 + 1.5) * PITCH && range(dot, 2)[1] < (5 + 1.5) * PITCH, 'the dot is by pin 1');
});

test('a scene has the board, the parts, solder on the solder side and jumpers under the board', () => {
  const { doc } = gen('555 blinker 2 Hz');
  doc.routes.wires.push({ net: 'GND', a: [1, 1], b: [6, 1] });
  const scene = buildScene(doc, cat);
  const kinds = k => scene.nodes.filter(n => n.kind === k);
  assert.equal(kinds('board').length, 1);
  assert.equal(kinds('part').length, doc.parts.length);
  assert.deepEqual(
    kinds('part').map(n => n.name),
    doc.parts.map(p => p.ref),
  );
  for (const kind of ['solder', 'wire']) {
    const all = kinds(kind).flatMap(points);
    assert.ok(all.length, kind);
    assert.ok(range(all, 1)[0] < -BOARD_MM, kind + ' reaches below the board');
    assert.ok(range(all, 1)[1] <= 1e-6, kind + ' stays under the parts');
  }
  const board = points(kinds('board')[0]);
  assert.deepEqual(
    range(board, 0).map(v => +v.toFixed(3)),
    [-PITCH / 2, (doc.board.cols - 0.5) * PITCH].map(v => +v.toFixed(3)),
  );
  for (const node of scene.nodes) for (const mesh of node.meshes) checkMesh(mesh, node.name);
});

test('stripboard shows its strips, and a part too tall for the box is marked', () => {
  const doc = addPart(newDoc(20, 10), cat, 'cap-elec-16', 4, 4);
  doc.board.strip = true;
  doc.routes.cuts = [{ x: 3, y: 2 }];
  doc.board.maxH = 5;
  const scene = buildScene(doc, cat);
  assert.ok(scene.nodes.find(n => n.kind === 'part').tall);
  assert.ok(scene.nodes[0].meshes.some(m => m.colour === '#d98b52'));
});

test('a part or board this view does not know is left out or boxed, never a crash', () => {
  const doc = addPart(newDoc(20, 10), cat, 'ne555', 4, 4);
  doc.board.kind = 'breadboard';
  doc.parts.push({ ref: 'X9', id: 'no-such-part', x: 1, y: 1, rot: 0 }, { ref: 'X8', id: 'ne555' });
  const scene = buildScene(doc, cat);
  assert.deepEqual(
    scene.nodes.filter(n => n.kind === 'part').map(n => n.name),
    ['U1'],
  );
  const odd = {
    get: id => ({ id, cat: 'new-thing', pins: [], g: { pins: [], body: { x: 0, y: 0, w: 3, h: 2 }, h: 4 } }),
  };
  assert.ok(partNode({ ref: 'Z1', id: 'pot-on-the-case', x: 0, y: 0, rot: 0 }, odd).meshes.length);
});

test('the .glb file is a valid glTF 2.0 with every accessor inside its buffer', () => {
  const { doc } = gen('555 blinker 2 Hz');
  const bytes = glb(buildScene(doc, cat));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x46546c67); // "glTF"
  assert.equal(view.getUint32(4, true), 2);
  assert.equal(view.getUint32(8, true), bytes.length);
  const jsonLength = view.getUint32(12, true);
  assert.equal(view.getUint32(16, true), 0x4e4f534a); // "JSON"
  assert.equal(jsonLength % 4, 0);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const at = 20 + jsonLength,
    binLength = view.getUint32(at, true);
  assert.equal(view.getUint32(at + 4, true), 0x004e4942); // "BIN"
  assert.equal(binLength % 4, 0);
  assert.equal(at + 8 + binLength, bytes.length);
  assert.equal(json.asset.version, '2.0');
  assert.equal(json.buffers.length, 1);
  assert.ok(json.buffers[0].byteLength <= binLength);
  for (const v of json.bufferViews) {
    assert.equal(v.byteOffset % 4, 0);
    assert.ok(v.byteOffset + v.byteLength <= json.buffers[0].byteLength);
  }
  const SIZE = { SCALAR: 1, VEC3: 3 },
    WIDTH = { 5125: 4, 5126: 4 };
  const read = i => {
    const a = json.accessors[i],
      v = json.bufferViews[a.bufferView],
      count = a.count * SIZE[a.type];
    assert.ok((a.byteOffset || 0) + count * WIDTH[a.componentType] <= v.byteLength, 'accessor ' + i);
    const start = at + 8 + v.byteOffset + (a.byteOffset || 0);
    return Array.from({ length: count }, (_, k) =>
      a.componentType === 5126 ? view.getFloat32(start + 4 * k, true) : view.getUint32(start + 4 * k, true),
    );
  };
  for (const mesh of json.meshes)
    for (const { attributes, indices, material } of mesh.primitives) {
      const position = json.accessors[attributes.POSITION],
        values = read(attributes.POSITION);
      read(attributes.NORMAL);
      assert.ok(read(indices).every(i => i < position.count));
      for (const k of [0, 1, 2]) {
        let lo = Infinity,
          hi = -Infinity;
        for (let i = k; i < values.length; i += 3) {
          lo = Math.min(lo, values[i]);
          hi = Math.max(hi, values[i]);
        }
        assert.deepEqual([position.min[k], position.max[k]], [lo, hi]);
      }
      assert.ok(json.materials[material].pbrMetallicRoughness.baseColorFactor.length === 4);
    }
  assert.ok(json.nodes.some(n => n.name === 'U1'));
  // metres: a board of 40 holes is about 10 cm
  const widest = Math.max(...json.accessors.filter(a => a.max).map(a => a.max[0]));
  assert.ok(widest > 0.01 && widest < 0.5, String(widest));
});

test('a 70 x 50 board is built fast and stays small enough to draw smoothly', () => {
  let doc = newDoc(70, 50);
  for (let y = 2; y < 46; y += 6) for (let x = 2; x < 66; x += 6) doc = addPart(doc, cat, 'ne555', x, y);
  const start = performance.now();
  const scene = buildScene(doc, cat);
  const took = performance.now() - start;
  const triangles = scene.nodes.flatMap(n => n.meshes).reduce((sum, m) => sum + m.indices.length / 3, 0);
  assert.ok(triangles < 250000, String(triangles));
  assert.ok(took < 3000, `${took} ms`);
});
