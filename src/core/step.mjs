// The assembled board as a STEP file, for drawing a case around it in CAD. One solid each for the board (with its
// mounting holes), every part's body (a cylinder for the round ones, a box for the rest) and every joint under the
// board, each with its colour. Millimetres, Z up, board top at Z 0; Y is the page's Y turned round, so that nothing
// comes out mirrored.
import { bodyRect, partDef, pinHoles, PITCH } from './doc.mjs';
import { dimsOf } from './dims.mjs';
import { kindOf, ledColour, pcbColour, EPOXY, METAL } from './art.mjs';
import { MOUNT, mountsOf } from './mounts.mjs';

const JOINT = { side: 1.8, depth: 1.5 }; // room a solder joint and the cut lead take under the board
const UPRIGHT = new Set(['elcap', 'led', 'buzzer']); // round, standing on the board
const LYING = new Set(['resistor', 'diode', 'ferrite', 'fuse']); // round, lying along the longer side
const BOARD = '#2c7a4b';
const COLOURS = {
  resistor: '#d9b98c',
  diode: '#2b2b30',
  ferrite: '#3a3a3f',
  fuse: '#e8edf2',
  elcap: '#24407a',
  buzzer: '#202124',
  disc: '#d98a2b',
  film: '#c0392b',
  tant: '#e0a100',
  crystal: METAL,
  header: '#202124',
  femhdr: '#202124',
  terminal: '#2e8b57',
  relay: '#2f6fd0',
};
const colourOf = (def, value) => {
  const kind = kindOf(def);
  if (kind === 'led') return ledColour(def, value);
  if (kind === 'module' || kind === 'screen') return pcbColour(def);
  return COLOURS[kind] || EPOXY;
};

/** The body of one part as a STEP solid: round where the real part is, else a box. */
function body(step, name, kind, r, h) {
  const x = [r.x0 * PITCH, r.x1 * PITCH],
    y = [-r.y1 * PITCH, -r.y0 * PITCH],
    w = x[1] - x[0],
    d = y[1] - y[0];
  if (UPRIGHT.has(kind))
    return step.cylinder(name, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, 0], [0, 0, 1], [1, 0, 0], Math.min(w, d) / 2, h);
  if (LYING.has(kind)) {
    const radius = Math.min(w > d ? d : w, h) / 2;
    return w > d
      ? step.cylinder(name, [x[0], (y[0] + y[1]) / 2, radius], [1, 0, 0], [0, 0, 1], radius, w)
      : step.cylinder(name, [(x[0] + x[1]) / 2, y[0], radius], [0, 1, 0], [0, 0, 1], radius, d);
  }
  return step.solid(name, [x[0], y[0], 0], [x[1], y[1], h]);
}

const num = v => {
  const s = String(+v.toFixed(4));
  return s.includes('.') ? s : s + '.';
};
// ISO 10303-21 writes anything beyond plain ASCII as the code of each character in hex
const hex = run => {
  const codes = [...run].map(c => c.codePointAt(0)),
    wide = codes.some(c => c > 0xffff);
  return `\\X${wide ? 4 : 2}\\${codes
    .map(c =>
      c
        .toString(16)
        .toUpperCase()
        .padStart(wide ? 8 : 4, '0'),
    )
    .join('')}\\X0\\`;
};
const quote = s =>
  `'${String(s)
    .replace(/\\/g, '\\\\')
    .replace(/[^ -~]+/g, hex)
    .replace(/'/g, "''")}'`;

function writer() {
  const lines = [];
  const add = text => `#${lines.push(text)}`;
  const tuple = list => `(${list.join(',')})`;
  const point = p => add(`CARTESIAN_POINT('',${tuple(p.map(num))})`);
  const dir = d => add(`DIRECTION('',${tuple(d.map(num))})`);
  const axis = (at, z, x) => add(`AXIS2_PLACEMENT_3D('',${point(at)},${dir(z)},${dir(x)})`);
  const vertex = p => add(`VERTEX_POINT('',${point(p)})`);
  const edge = (a, b, curve) => add(`EDGE_CURVE('',${a},${b},${curve},.T.)`);
  const line = (a, b, va, vb) => {
    const d = b.map((v, i) => v - a[i]),
      length = Math.hypot(...d);
    return edge(va, vb, add(`LINE('',${point(a)},${add(`VECTOR('',${dir(d.map(v => v / length))},${num(length)})`)})`));
  };
  const oriented = (e, forward) => add(`ORIENTED_EDGE('',*,*,${e},${forward ? '.T.' : '.F.'})`);
  const loop = edges => add(`EDGE_LOOP('',${tuple(edges)})`);
  const bound = (l, outer) => add(`${outer ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'}('',${l},.T.)`);
  const face = (bounds, surface, same) => add(`ADVANCED_FACE('',${tuple(bounds)},${surface},${same ? '.T.' : '.F.'})`);

  // A box from (x0, y0, z0) to (x1, y1, z1), with round holes going straight through it from top to bottom.
  const solid = (name, [x0, y0, z0], [x1, y1, z1], holes = [], radius = 0) => {
    const corners = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const at = (i, z) => [...corners[i % 4], z];
    const low = corners.map((_, i) => vertex(at(i, z0))),
      high = corners.map((_, i) => vertex(at(i, z1)));
    const along = (z, v) => corners.map((_, i) => line(at(i, z), at(i + 1, z), v[i], v[(i + 1) % 4]));
    const bottom = along(z0, low),
      top = along(z1, high),
      up = corners.map((_, i) => line(at(i, z0), at(i, z1), low[i], high[i]));
    // the two circles of each hole, and the seam that joins them
    const rims = holes.map(([x, y]) => {
      const [a, b] = [z0, z1].map(z => vertex([x + radius, y, z]));
      const circle = (z, v) => edge(v, v, add(`CIRCLE('',${axis([x, y, z], [0, 0, 1], [1, 0, 0])},${num(radius)})`));
      return {
        x,
        y,
        low: circle(z0, a),
        high: circle(z1, b),
        seam: line([x + radius, y, z0], [x + radius, y, z1], a, b),
      };
    });
    const plane = (p, z, x) => add(`PLANE('',${axis(p, z, x)})`);
    const faces = [
      // each loop runs anticlockwise seen from outside, holes the other way
      face(
        [
          bound(loop([3, 2, 1, 0].map(i => oriented(bottom[i], false))), true),
          ...rims.map(r => bound(loop([oriented(r.low, true)]), false)),
        ],
        plane([x0, y0, z0], [0, 0, -1], [1, 0, 0]),
        true,
      ),
      face(
        [
          bound(loop(top.map(e => oriented(e, true))), true),
          ...rims.map(r => bound(loop([oriented(r.high, false)]), false)),
        ],
        plane([x0, y0, z1], [0, 0, 1], [1, 0, 0]),
        true,
      ),
      ...corners.map((_, i) => {
        const j = (i + 1) % 4,
          run = at(i + 1, z0).map((v, k) => v - at(i, z0)[k]),
          length = Math.hypot(...run),
          x = run.map(v => v / length);
        return face(
          [
            bound(
              loop([oriented(bottom[i], true), oriented(up[j], true), oriented(top[i], false), oriented(up[i], false)]),
              true,
            ),
          ],
          plane(at(i, z0), [x[1], -x[0], 0], x),
          true,
        );
      }),
      // the wall of a hole faces its own axis, against the direction of the cylinder
      ...rims.map(r =>
        face(
          [
            bound(
              loop([oriented(r.low, false), oriented(r.seam, true), oriented(r.high, true), oriented(r.seam, false)]),
              true,
            ),
          ],
          add(`CYLINDRICAL_SURFACE('',${axis([r.x, r.y, z0], [0, 0, 1], [1, 0, 0])},${num(radius)})`),
          false,
        ),
      ),
    ];
    return add(`MANIFOLD_SOLID_BREP(${quote(name)},${add(`CLOSED_SHELL('',${tuple(faces)})`)})`);
  };
  // A cylinder from the middle of one end along dir (a unit axis), with side a unit direction square to it.
  const cylinder = (name, base, along, side, radius, length) => {
    const top = base.map((v, i) => v + along[i] * length);
    const rim = p => p.map((v, i) => v + side[i] * radius);
    const a = vertex(rim(base)),
      b = vertex(rim(top));
    const circle = (p, v) => edge(v, v, add(`CIRCLE('',${axis(p, along, side)},${num(radius)})`));
    const low = circle(base, a),
      high = circle(top, b),
      seam = line(rim(base), rim(top), a, b);
    const back = along.map(v => -v || 0);
    const faces = [
      face([bound(loop([oriented(low, false)]), true)], add(`PLANE('',${axis(base, back, side)})`), true),
      face([bound(loop([oriented(high, true)]), true)], add(`PLANE('',${axis(top, along, side)})`), true),
      face(
        [bound(loop([oriented(low, true), oriented(seam, true), oriented(high, false), oriented(seam, false)]), true)],
        add(`CYLINDRICAL_SURFACE('',${axis(base, along, side)},${num(radius)})`),
        true,
      ),
    ];
    return add(`MANIFOLD_SOLID_BREP(${quote(name)},${add(`CLOSED_SHELL('',${tuple(faces)})`)})`);
  };
  const paint = (item, hex) => {
    const rgb = [1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255));
    const colour = add(`COLOUR_RGB('',${rgb.join(',')})`);
    const fill = add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${colour})`)}))`);
    const sides = add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${fill})`)}))`);
    const style = add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${sides})`)}))`);
    return add(`STYLED_ITEM('',(${style}),${item})`);
  };
  return { lines, add, axis, solid, cylinder, paint };
}

export function stepFile(doc, cat, name = 'board') {
  const { thickness, border } = dimsOf(doc.board),
    { cols, rows } = doc.board,
    step = writer(),
    { add } = step;
  const at = (x, y) => [x * PITCH, -y * PITCH];
  const solids = [
    step.solid(
      'Board',
      [-border, -(rows - 1) * PITCH - border, -thickness],
      [(cols - 1) * PITCH + border, border, 0],
      mountsOf(doc.board).map(([x, y]) => at(x, y)),
      MOUNT.drill / 2,
    ),
  ];
  const styles = [step.paint(solids[0], BOARD)];
  const put = (item, colour) => {
    solids.push(item);
    styles.push(step.paint(item, colour));
  };
  for (const part of doc.parts) {
    if (part.onCase || !cat.get(part.id)) continue;
    const r = bodyRect(part, cat),
      h = partDef(part, cat).g.h;
    if (!(h > 0 && r.x1 > r.x0 && r.y1 > r.y0)) continue;
    const def = partDef(part, cat);
    put(body(step, `${part.ref} ${cat.get(part.id).name}`, kindOf(def), r, h), colourOf(def, part.value));
    for (const pin of pinHoles(part, cat)) {
      if (doc.board.bread || pin.x < 0 || pin.y < 0 || pin.x >= cols || pin.y >= rows) continue;
      const [x, y] = at(pin.x, pin.y),
        half = JOINT.side / 2;
      put(
        step.solid(`${pin.id} joint`, [x - half, y - half, -thickness - JOINT.depth], [x + half, y + half, -thickness]),
        METAL,
      );
    }
  }
  const context = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${context})`);
  const product = add(
    `PRODUCT(${quote(name)},${quote(name)},'',(${add(`PRODUCT_CONTEXT('',${context},'mechanical')`)}))`,
  );
  const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const definition = add(
    `PRODUCT_DEFINITION('design','',${formation},${add(`PRODUCT_DEFINITION_CONTEXT('part definition',${context},'design')`)})`,
  );
  const shape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  const mm = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'),
    radian = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'),
    steradian = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const fine = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${mm},'distance_accuracy_value','')`);
  const space = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${fine}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${radian},${steradian}))REPRESENTATION_CONTEXT('',''))`,
  );
  const origin = step.axis([0, 0, 0], [0, 0, 1], [1, 0, 0]);
  const brep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[origin, ...solids].join(',')}),${space})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${brep})`);
  add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styles.join(',')}),${space})`);
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Perfwright board'),'2;1');",
    `FILE_NAME(${quote(name + '.step')},'',(''),(''),'Perfwright','Perfwright','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...step.lines.map((text, i) => `#${i + 1}=${text};`),
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}
