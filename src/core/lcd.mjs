// The HD44780 controller of character displays: takes bytes, keeps the letters. 16 x 2 and 20 x 4.
const ROWS = [0, 64, 20, 84];
export class CharacterDisplay {
  constructor(columns, rows) {
    this.columns = columns;
    this.rows = rows;
    this.four = false;
    this.high = null;
    this.ram = new Uint8Array(128).fill(32);
    this.at = 0;
    this.cg = false;
    this.dir = 1;
    this.on = false;
    this.shift = 0;
    this.version = 0; // grows when the picture may have changed
  }
  // the eight data lines at the end of a pulse on E; with four wires the lower half counts for nothing
  take(data, rs) {
    if (!this.four) return this.byte(data, rs);
    if (this.high === null) {
      this.high = data & 0xf0;
      return;
    }
    const whole = this.high | (data >> 4);
    this.high = null;
    this.byte(whole, rs);
  }
  byte(b, rs) {
    this.version++;
    const move = d => {
      this.at = (this.at + d) & 127;
      if (this.at === 40) this.at = 64;
      else if (this.at === 104) this.at = 0;
      else if (this.at === 127) this.at = 103;
      else if (this.at === 63) this.at = 39;
    };
    if (rs) {
      if (!this.cg) {
        this.ram[this.at] = b;
        move(this.dir);
      }
      return;
    }
    if (b & 0x80) {
      this.at = b & 127;
      this.cg = false;
    } else if (b & 0x40) this.cg = true;
    else if (b & 0x20) {
      this.four = !(b & 0x10);
      this.high = null;
    } else if (b & 0x10) {
      if (b & 8) this.shift += b & 4 ? -1 : 1;
      else move(b & 4 ? 1 : -1);
    } else if (b & 8) this.on = !!(b & 4);
    else if (b & 4) this.dir = b & 2 ? 1 : -1;
    else if (b & 2) {
      this.at = 0;
      this.shift = 0;
      this.cg = false;
    } else if (b & 1) {
      this.ram.fill(32);
      this.at = 0;
      this.shift = 0;
      this.dir = 1;
      this.cg = false;
    }
  }
  lines() {
    return ROWS.slice(0, this.rows).map(row =>
      !this.on
        ? ' '.repeat(this.columns)
        : Array.from({ length: this.columns }, (_, k) => {
            const half = row & 64,
              c = this.ram[half + ((((row - half + k + this.shift) % 40) + 40) % 40)];
            return c < 16 ? '\u25a1' : c === 0xdf ? '\u00b0' : c < 32 || c > 126 ? ' ' : String.fromCharCode(c);
          }).join(''),
    );
  }
}
