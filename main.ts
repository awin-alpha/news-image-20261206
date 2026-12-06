// The World in One Day — entry program for the 6 December 2026 news image.
//
// What it does: takes the poster stored beside this file (entry.png) and
// delivers it to the output directory the grader mounts, then double-checks
// its own delivery by reading the copy back and comparing a checksum, and
// reports the poster's size and dimensions against the contest's gate
// limits so a bad file is loud on stderr instead of silent.
//
// The output directory is /output inside the grader; when running anywhere
// else, MAKEFUN_OUTPUT_DIR names the stand-in directory.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join as joinPath } from 'node:path';
import { fileURLToPath } from 'node:url';

const GATE = { bytes: 1_048_576, width: 1024, height: 1024 };
const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = joinPath(here, 'entry.png');
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const destPath = joinPath(outDir, 'entry.png');

// A small checksum (FNV-1a over the bytes) so the read-back comparison is
// stronger than a length check alone.
function checksum(buf: Buffer): string {
  let h = 0x811c9dc5;
  for (const byte of buf) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// Width and height of a PNG from its header chunk, or of a JPEG by walking
// its marker segments to a start-of-frame; null when it is neither format.
function dimensions(buf: Buffer): { w: number; h: number } | null {
  const isPng = buf.length > 24 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (isPng) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 < buf.length) {
      if (buf[pos] !== 0xff) break;
      const marker = buf[pos + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { w: buf.readUInt16BE(pos + 7), h: buf.readUInt16BE(pos + 5) };
      }
      // Restart and padding markers carry no length field; step over just
      // the marker itself. Start of scan means the frame header is past.
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { pos += 2; continue; }
      if (marker === 0xda || marker === 0xd9) return null;
      pos += 2 + buf.readUInt16BE(pos + 2);
    }
  }
  return null;
}

const poster = await readFile(sourcePath);
await mkdir(outDir, { recursive: true });
await writeFile(destPath, poster);

const delivered = await readFile(destPath);
if (delivered.length !== poster.length || checksum(delivered) !== checksum(poster)) {
  console.error(`main.ts: delivery check failed — ${destPath} is not the shipped poster`);
  process.exit(1);
}

const size = dimensions(poster);
const problems: string[] = [];
if (poster.length > GATE.bytes) problems.push(`entry.png is ${poster.length} bytes, over the ${GATE.bytes}-byte cap`);
if (size === null) problems.push('entry.png is not a readable PNG or JPEG');
else if (size.w > GATE.width || size.h > GATE.height) problems.push(`entry.png is ${size.w}x${size.h}, over the ${GATE.width}x${GATE.height} cap`);
if (problems.length > 0) {
  console.error(`main.ts: copied entry.png, but the gate would refuse it:`);
  for (const p of problems) console.error(`  - ${p}`);
} else {
  console.error(`main.ts: delivered entry.png (${poster.length} bytes, ${size!.w}x${size!.h}) to ${destPath}`);
}
