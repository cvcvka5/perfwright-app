// The camera of the 3D view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { camera, look, orbit, pan, zoom } from '../src/core/camera.mjs';

const scene = { centre: [50, -0.8, 30], size: { w: 100, d: 60 } };
// where a point of the board lands on the screen, -1 to 1
function screen(cam, [x, y, z]) {
  const m = look(cam, 1.5);
  const at = [0, 1, 2, 3].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
  return [at[0] / at[3], at[1] / at[3], at[3]];
}

test('the component side is seen like the board view: column to the right, row downward', () => {
  const cam = camera(scene, 'top', 1.5);
  const here = screen(cam, scene.centre);
  assert.ok(Math.hypot(here[0], here[1]) < 1e-6);
  assert.ok(screen(cam, [90, 0, 30])[0] > 0.3);
  assert.ok(screen(cam, [50, 0, 55])[1] < -0.3);
});

test('the solder side is mirrored left to right and keeps the top row at the top', () => {
  const cam = camera(scene, 'bottom', 1.5);
  assert.ok(screen(cam, [90, -2, 30])[0] < -0.3);
  assert.ok(screen(cam, [50, -2, 55])[1] < -0.3);
});

test('the whole board fits, in a wide window and a tall one', () => {
  for (const aspect of [1.8, 0.5])
    for (const side of ['top', 'bottom', 'angle']) {
      const cam = camera(scene, side, aspect);
      for (const corner of [
        [0, 0, 0],
        [100, 0, 0],
        [0, 0, 60],
        [100, 0, 60],
      ]) {
        const m = look(cam, aspect),
          [x, y, z] = corner;
        const [sx, sy, sw] = [0, 1, 3].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
        assert.ok(Math.abs(sx / sw) <= 1 && Math.abs(sy / sw) <= 1, `${side} ${aspect} ${corner}`);
      }
    }
});

test('orbit, pan and zoom stay within reason', () => {
  const cam = camera(scene, 'top', 1.5);
  assert.ok(orbit(cam, 0, 99).tilt <= Math.PI / 2);
  assert.ok(orbit(cam, 0, -99).tilt >= -Math.PI / 2);
  assert.ok(zoom(cam, 1e-9).distance >= 10);
  assert.ok(zoom(cam, 1e9).distance <= 2000);
  // dragging to the right takes the board with it
  assert.ok(screen(pan(cam, 0.2, 0), scene.centre)[0] > 0.1);
  assert.ok(screen(pan(cam, 0, 0.2), scene.centre)[1] < -0.1);
  assert.notDeepEqual(cam, orbit(cam, 0.3, 0));
  assert.deepEqual(cam, camera(scene, 'top', 1.5)); // nothing changes in place
});
