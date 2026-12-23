// The camera of the 3D view: it circles a point of the board. Every move returns a new camera.
// turn is the angle around the board, tilt the height: a quarter turn up looks straight down on the parts.

const FOV = 0.6,
  HALF = Math.PI / 2;
const SIDES = {
  top: { turn: 0, tilt: HALF },
  bottom: { turn: Math.PI, tilt: -HALF },
  angle: { turn: -0.45, tilt: 0.85 },
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// towards the eye, to the right and up, seen from a camera
function axes({ turn, tilt }) {
  const [st, ct, se, ce] = [Math.sin(turn), Math.cos(turn), Math.sin(tilt), Math.cos(tilt)];
  return {
    back: [ce * st, se, ce * ct],
    right: [ct, 0, -st],
    up: [-se * st, ce, -se * ct],
  };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The camera that shows the whole board from one side: 'top', 'bottom' or 'angle'
export function camera(scene, side, aspect) {
  const { turn, tilt } = SIDES[side],
    { right, up, back } = axes({ turn, tilt }),
    tan = Math.tan(FOV / 2);
  let distance = 0;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const corner = [(x * scene.size.w) / 2, 0, (z * scene.size.d) / 2];
      const across = Math.abs(dot(corner, right)) / (tan * aspect),
        high = Math.abs(dot(corner, up)) / tan;
      distance = Math.max(distance, Math.max(across, high) * 1.08 + dot(corner, back) + 8);
    }
  return { turn, tilt, distance, target: [...scene.centre] };
}
export const orbit = (cam, turn, tilt) => ({
  ...cam,
  turn: cam.turn + turn,
  tilt: clamp(cam.tilt + tilt, -HALF, HALF),
});
export const zoom = (cam, factor) => ({ ...cam, distance: clamp(cam.distance * factor, 10, 2000) });
// dx and dy are shares of the height of the window, to the right and down: the board follows the finger
export function pan(cam, dx, dy) {
  const { right, up } = axes(cam),
    size = 2 * cam.distance * Math.tan(FOV / 2);
  return { ...cam, target: cam.target.map((v, i) => v + (up[i] * dy - right[i] * dx) * size) };
}
// The matrix from millimetres on the board to the screen, column by column as WebGL wants it
export function look(cam, aspect) {
  const { right, up, back } = axes(cam),
    eye = cam.target.map((v, i) => v + back[i] * cam.distance),
    near = Math.max(1, cam.distance - 600),
    far = cam.distance + 600,
    f = 1 / Math.tan(FOV / 2),
    depth = (far + near) / (near - far),
    shift = (2 * far * near) / (near - far);
  const rows = [right, up, back].map(a => [...a, -dot(a, eye)]);
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    out[4 * c] = (f / aspect) * rows[0][c];
    out[4 * c + 1] = f * rows[1][c];
    out[4 * c + 2] = depth * rows[2][c] + (c === 3 ? shift : 0);
    out[4 * c + 3] = -rows[2][c];
  }
  return out;
}
// the direction of the eye, for the light
export const facing = cam => axes(cam).back;
