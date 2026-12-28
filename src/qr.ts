/**
 * A QR code for the terminal, so that nobody has to type a key into a phone. Bytes only, error correction level L,
 * versions 1 to 20, which is 858 characters. The standard is ISO/IEC 18004.
 */

/** For versions 1 to 20: check bytes in each block, and the number of blocks. */
const CHECK = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28];
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];
const LEVEL_L = 1;

type Grid = boolean[][];

export function qr(text: string): Grid {
  const bytes = Buffer.from(text);
  const version = BLOCKS.findIndex((_, i) => bytes.length <= room(i + 1)) + 1;
  if (!version) throw new Error('Too long for a QR code.');
  const bits = interleave(encode(bytes, version), version);
  const made = [0, 1, 2, 3, 4, 5, 6, 7].map(mask => draw(version, bits, mask));
  return made.reduce((best, grid) => (penalty(grid) < penalty(best) ? grid : best));
}

/** Two rows in each line, light on dark or dark on light alike, since it brings its own white. */
export function forTerminal(grid: Grid): string {
  const quiet = 2;
  const dark = (x: number, y: number) => grid[y - quiet]?.[x - quiet] ?? false;
  const size = grid.length + 2 * quiet;
  const lines: string[] = [];
  for (let y = 0; y < size; y += 2) {
    let line = '';
    for (let x = 0; x < size; x++) line += [' ', '▄', '▀', '█'][(dark(x, y) ? 2 : 0) + (dark(x, y + 1) ? 1 : 0)];
    lines.push(`\x1b[30;107m${line}\x1b[0m`);
  }
  return lines.join('\n');
}

const sizeOf = (version: number) => 17 + 4 * version;
const lengthBits = (version: number) => (version < 10 ? 8 : 16);

/** Bytes of all kinds that fit, counted from what the fixed patterns leave free. */
function capacity(version: number): number {
  const spots = centres(version).length;
  const alignment = spots ? (25 * spots - 10) * spots - 55 : 0;
  return Math.floor(((16 * version + 128) * version + 64 - alignment - (version >= 7 ? 36 : 0)) / 8);
}

const dataBytes = (version: number) => capacity(version) - CHECK[version - 1] * BLOCKS[version - 1];
const room = (version: number) => dataBytes(version) - Math.ceil((4 + lengthBits(version)) / 8);

function encode(bytes: Buffer, version: number): number[] {
  let bits = '0100' + bytes.length.toString(2).padStart(lengthBits(version), '0');
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  const full = dataBytes(version) * 8;
  bits += '0'.repeat(Math.min(4, full - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const out = bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2));
  for (let pad = 0xec; out.length < full / 8; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Splits into blocks, adds the check bytes to each, and takes one byte of each in turn. */
function interleave(data: number[], version: number): number[] {
  const count = BLOCKS[version - 1];
  const short = Math.floor(data.length / count);
  const longer = data.length % count; // so many blocks, the last ones, have a byte more
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < count; i++) blocks.push(data.slice(at, (at += short + (i >= count - longer ? 1 : 0))));
  const checks = blocks.map(block => remainder(block, CHECK[version - 1]));
  const take = (from: number[][]) => Array.from({ length: Math.max(...from.map(b => b.length)) }, (_, i) => from.flatMap(b => b.slice(i, i + 1))).flat();
  return [...take(blocks), ...take(checks)];
}

/** Multiplication in the field of 256 elements that QR codes use. */
function times(a: number, b: number): number {
  let product = 0;
  for (let i = 7; i >= 0; i--) product = (product << 1) ^ ((product >> 7) * 0x11d) ^ (((b >> i) & 1) * a);
  return product;
}

/** Reed-Solomon check bytes. */
function remainder(data: number[], degree: number): number[] {
  let divisor = [1];
  for (let i = 0, root = 1; i < degree; i++, root = times(root, 2)) {
    divisor = [...divisor, 0].map((value, j) => value ^ (j ? times(divisor[j - 1], root) : 0));
  }
  const rest = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    for (let i = 0; i < degree; i++) rest[i] ^= times(divisor[i + 1], factor);
  }
  return rest;
}

/** Where the small squares go, along each side. */
function centres(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => sizeOf(version) - 7 - (count - 2 - i) * step)];
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function draw(version: number, bytes: number[], mask: number): Grid {
  const size = sizeOf(version);
  const grid: (boolean | undefined)[][] = Array.from({ length: size }, () => new Array(size).fill(undefined));
  const set = (x: number, y: number, dark: boolean) => {
    if (grid[y]?.[x] !== undefined || y < 0 || x < 0 || y >= size || x >= size) return;
    grid[y][x] = dark;
  };
  const square = (cx: number, cy: number, reach: number, light: number[]) => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) set(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };

  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) square(x, y, 4, [2, 4]);
  const spots = centres(version);
  const last = size - 7;
  for (const x of spots) for (const y of spots) if (!((x === 6 && y === 6) || (x === 6 && y === last) || (x === last && y === 6))) square(x, y, 2, [1]);
  for (let i = 0; i < size; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }

  const format = ((LEVEL_L << 3) | mask) << 10;
  const formatBits = (format | divide(format, 0x537, 10)) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const dark = ((formatBits >> i) & 1) === 1;
    if (i < 8) set(8, i < 6 ? i : i + 1, dark);
    else set(i === 8 ? 7 : 14 - i, 8, dark);
    if (i < 8) set(size - 1 - i, 8, dark);
    else set(8, size - 15 + i, dark);
  }
  set(8, size - 8, true);
  if (version >= 7) {
    const versionBits = (version << 12) | divide(version << 12, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const dark = ((versionBits >> i) & 1) === 1;
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }

  // Two columns at a time from the right, up and down in turn, past the column of the timing pattern.
  let at = 0;
  for (let right = size - 1, up = true; right >= 1; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (grid[y][x] !== undefined) continue;
        const bit = at < bytes.length * 8 ? (bytes[at >> 3] >> (7 - (at & 7))) & 1 : 0;
        at++;
        grid[y][x] = (bit === 1) !== MASKS[mask](x, y);
      }
    }
  }
  return grid as Grid;
}

/** The remainder of a division of bits, for the format and the version. */
function divide(value: number, by: number, degree: number): number {
  for (let i = 31 - Math.clz32(value); i >= degree; i--) if ((value >> i) & 1) value ^= by << (i - degree);
  return value;
}

/** How hard a code is to read: long runs, solid squares, patterns like the corners, and too much of one colour. */
function penalty(grid: Grid): number {
  const size = grid.length;
  let points = 0;
  let dark = 0;
  for (const rows of [grid, grid.map((_, x) => grid.map(row => row[x]))]) {
    for (const row of rows) {
      const line = row.map(Number).join('');
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) points += run.length - 2;
      points += 40 * (line.match(/(?=00001011101|10111010000)/g) ?? []).length;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x]) dark++;
      if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) points += 3;
    }
  }
  return points + 10 * Math.floor(Math.abs((dark * 20) / size ** 2 - 10));
}
