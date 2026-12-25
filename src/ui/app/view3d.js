// The 3D view: the board drawn with WebGL, turned by mouse, fingers or keys, and saved as a picture or a .glb.

const VERTEX = `attribute vec3 at, normal, colour; uniform mat4 view; varying vec3 n, c;
void main() { n = normal; c = colour; gl_Position = view * vec4(at, 1.0); }`;
const FRAGMENT = `precision mediump float; uniform vec3 eye; varying vec3 n, c;
void main() {
  vec3 u = normalize(n);
  float light = 0.45 + 0.42 * max(dot(u, eye), 0.0) + 0.18 * abs(dot(u, normalize(vec3(0.35, 0.8, 0.45))));
  gl_FragColor = vec4(c * light, 1.0);
}`;
let v3d = null; // what is open: { scene, cam, gl, count, frame }

const v3dAspect = () => $('v3dcanvas').clientWidth / Math.max(1, $('v3dcanvas').clientHeight);

function v3dProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  return program;
}
// the whole scene in one buffer: position, normal and colour of every corner of every triangle
function v3dUpload() {
  const { gl, scene } = v3d;
  let count = 0;
  for (const node of scene.nodes) for (const mesh of node.meshes) count += mesh.indices.length;
  const data = new Float32Array(count * 9);
  let at = 0;
  for (const node of scene.nodes)
    for (const { positions, normals, indices, colour } of node.meshes) {
      let rgb = [1, 3, 5].map(i =>
        parseInt(
          (colour.length === 4 ? '#' + [...colour.slice(1)].map(c => c + c).join('') : colour).slice(i, i + 2),
          16,
        ),
      );
      // a part over the height limit of the project is tinted red
      if (node.tall) rgb = rgb.map((v, i) => v * 0.35 + [255, 107, 94][i] * 0.65);
      for (const i of indices) {
        for (let k = 0; k < 3; k++) {
          data[at + k] = positions[3 * i + k];
          data[at + 3 + k] = normals[3 * i + k];
          data[at + 6 + k] = rgb[k] / 255;
        }
        at += 9;
      }
    }
  const program = v3dProgram(gl);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  ['at', 'normal', 'colour'].forEach((name, i) => {
    const where = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(where);
    gl.vertexAttribPointer(where, 3, gl.FLOAT, false, 36, 12 * i);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  Object.assign(v3d, {
    count,
    view: gl.getUniformLocation(program, 'view'),
    eye: gl.getUniformLocation(program, 'eye'),
  });
}
let v3dPaper = false; // for a picture that will be printed
function v3dDraw() {
  const { gl, cam } = v3d || {};
  if (!gl) return;
  const canvas = $('v3dcanvas'),
    ratio = Math.min(2, devicePixelRatio || 1),
    w = Math.round(canvas.clientWidth * ratio),
    h = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  gl.viewport(0, 0, w, h);
  if (v3dPaper) gl.clearColor(1, 1, 1, 1);
  else gl.clearColor(0.055, 0.067, 0.086, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(v3d.view, false, VIEW3D.look(cam, w / Math.max(1, h)));
  gl.uniform3fv(v3d.eye, VIEW3D.facing(cam));
  gl.drawArrays(gl.TRIANGLES, 0, v3d.count);
}
// one drawing per screen refresh, and none while nothing moves
function v3dMove(change) {
  if (!v3d?.gl) return;
  v3d.cam = change(v3d.cam);
  v3d.frame ||= requestAnimationFrame(() => {
    if (v3d) v3d.frame = 0;
    v3dDraw();
  });
}
const v3dSide = side => v3dMove(() => VIEW3D.camera(v3d.scene, side, v3dAspect()));
function v3dNote(text) {
  $('v3dnote').textContent = text;
  $('v3dnote').hidden = !text;
  $('v3dcanvas').hidden = !!text;
  for (const b of $('view3d').querySelectorAll('[data-v3d]')) b.disabled = !!text && b.dataset.v3d !== 'glb';
}
function show3d() {
  closeMenus();
  if (!$('view3d').open) $('view3d').showModal();
  v3d = { scene: buildScene(doc, cat) };
  v3dNote('');
  try {
    const canvas = $('v3dcanvas');
    v3d.gl = canvas.getContext('webgl', { antialias: true });
    if (!v3d.gl) throw new Error('no WebGL');
    v3dUpload();
    v3d.cam = VIEW3D.camera(v3d.scene, 'angle', v3dAspect());
    v3dDraw();
    canvas.focus();
  } catch {
    v3d.gl = null;
    v3dNote(
      'This browser cannot draw in 3D: WebGL is off or missing. The rest of Perfwright works as before, and Export .glb still saves a model for another 3D viewer.',
    );
  }
}
async function v3dClick(what) {
  if (what === 'glb')
    return saveNow({ name: fileName() + '.glb', blob: new Blob([glb(v3d.scene)], { type: 'model/gltf-binary' }) });
  if (what === 'shot') {
    v3dDraw(); // the picture must be read before the browser clears the canvas
    return $('v3dcanvas').toBlob(blob => blob && saveNow({ name: fileName() + '-3d.png', blob }), 'image/png');
  }
  v3dSide(what);
}

$('v3d').onclick = show3d;
$('view3d').addEventListener('click', e => {
  const what = e.target.closest('[data-v3d]')?.dataset.v3d;
  if (what) v3dClick(what);
});
$('view3d').addEventListener('close', () => {
  if (v3d?.frame) cancelAnimationFrame(v3d.frame);
  if (v3d?.gl) v3d.gl.bufferData(v3d.gl.ARRAY_BUFFER, 0, v3d.gl.STATIC_DRAW);
  v3d = null;
});
new ResizeObserver(() => v3dMove(cam => cam)).observe($('v3dwrap'));

// ---- mouse, fingers, wheel, keys ----
const v3dPointers = new Map();
$('v3dcanvas').addEventListener('pointerdown', e => {
  e.preventDefault();
  $('v3dcanvas').focus();
  $('v3dcanvas').setPointerCapture(e.pointerId);
  v3dPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button > 0 || e.shiftKey });
});
$('v3dcanvas').addEventListener('pointermove', e => {
  const p = v3dPointers.get(e.pointerId);
  if (!p) return;
  const high = $('v3dcanvas').clientHeight,
    dx = e.clientX - p.x,
    dy = e.clientY - p.y,
    other = [...v3dPointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    // two fingers: spreading them zooms, moving them together pans
    const before = Math.hypot(p.x - other.x, p.y - other.y),
      after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    v3dMove(cam => VIEW3D.pan(VIEW3D.zoom(cam, before / Math.max(1, after)), dx / 2 / high, dy / 2 / high));
  } else if (p.pan) v3dMove(cam => VIEW3D.pan(cam, dx / high, dy / high));
  else v3dMove(cam => VIEW3D.orbit(cam, (-dx / high) * 3.5, (dy / high) * 3.5));
  p.x = e.clientX;
  p.y = e.clientY;
});
for (const end of ['pointerup', 'pointercancel'])
  $('v3dcanvas').addEventListener(end, e => v3dPointers.delete(e.pointerId));
$('v3dcanvas').addEventListener('contextmenu', e => e.preventDefault());
$('v3dcanvas').addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    v3dMove(cam => VIEW3D.zoom(cam, Math.exp(Math.sign(e.deltaY) * Math.min(100, Math.abs(e.deltaY)) * 0.0015)));
  },
  { passive: false },
);
$('view3d').addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (arrow && e.shiftKey) v3dMove(cam => VIEW3D.pan(cam, arrow[0] * 0.08, arrow[1] * 0.08));
  else if (arrow) v3dMove(cam => VIEW3D.orbit(cam, -arrow[0] * 0.15, arrow[1] * 0.15));
  else if (e.key === '+' || e.key === '=') v3dMove(cam => VIEW3D.zoom(cam, 0.85));
  else if (e.key === '-') v3dMove(cam => VIEW3D.zoom(cam, 1 / 0.85));
  else if (e.key === '1') v3dSide('top');
  else if (e.key === '2') v3dSide('bottom');
  else if (e.key === '0') v3dSide('angle');
  else return;
  e.preventDefault();
});
