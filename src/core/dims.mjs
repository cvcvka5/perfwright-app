// What a project can change about the board itself, in mm. doc.board keeps a value only when it is not the usual one.
import { PITCH, UNIT } from './doc.mjs';
import { clone } from './util.mjs';

export const DIMS = [
  { key: 'pitch', label: 'Hole spacing', min: 1, max: 10, usual: () => UNIT },
  { key: 'border', label: 'Edge beyond the outer holes', min: 0.5, max: 15, usual: board => dimsOf(board).pitch / 2 },
  { key: 'thickness', label: 'Board thickness', min: 0.4, max: 5, usual: () => 1.6 },
];
// a breadboard is bought as it is
export function dimsOf(board) {
  const pitch = (!board.bread && board.pitch) || UNIT;
  return {
    pitch,
    border: (!board.bread && board.border) || pitch / 2,
    thickness: board.thickness || 1.6,
  };
}
export function boardSize(board) {
  const { pitch, border } = dimsOf(board),
    mm = holes => +((holes - 1) * pitch + 2 * border).toFixed(2);
  return [mm(board.cols), mm(board.rows)];
}
const fits = ({ min, max }, mm) => typeof mm === 'number' && mm >= min && mm <= max;
export function setDim(doc, key, mm) {
  const dim = DIMS.find(d => d.key === key);
  if (!fits(dim, mm)) throw new Error(`${dim.label} must be between ${dim.min} and ${dim.max} mm`);
  const next = clone(doc);
  if (Math.abs(mm - dim.usual({ ...next.board, [key]: undefined })) < 1e-9) delete next.board[key];
  else next.board[key] = mm;
  return next;
}
// only numbers in range: project files are untrusted
export const readDims = board =>
  Object.fromEntries(DIMS.filter(d => fits(d, board[d.key])).map(d => [d.key, board[d.key]]));
export const pitchNow = () => PITCH;
