// C3.5: a FAT32 volume on the virtual microSD, as a computer would format it, and its root's files read
// back for the page. Source: Microsoft, "FAT File System Specification" (fatgen103): the boot sector's
// fields, FSInfo, the 8.3 entries with their lower-case bits, the long name entries and the end of a chain
// (>= 0FFFFFF8h). Cited, not copied. The firmware's own driver (FatFs) does all the writing.

/** Sectors of 512 bytes; the ones never written read as zeros. */
export interface Sectors {
  readonly count: number;
  read(lba: number): Uint8Array;
  write(lba: number, bytes: Uint8Array): void;
}

const PART = 8192;
const RESERVED = 32;
const PER_CLUSTER = 64;
const text = (b: Uint8Array, at: number, s: string) => {
  for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i);
};

/** An MBR with one FAT32 partition, empty, labelled FIRMLAB. */
export function formatFat32(disk: Sectors): void {
  const size = disk.count - PART;
  let fat = 1;
  // each FAT holds the entries of the clusters that are left
  while (fat * 128 < Math.floor((size - RESERVED - 2 * fat) / PER_CLUSTER) + 2) fat++;
  const clusters = Math.floor((size - RESERVED - 2 * fat) / PER_CLUSTER);

  const mbr = new Uint8Array(512);
  const m = new DataView(mbr.buffer);
  mbr[446 + 4] = 0x0c; // FAT32, LBA
  mbr.fill(0xff, 446 + 1, 446 + 4);
  mbr.fill(0xff, 446 + 5, 446 + 8);
  m.setUint32(446 + 8, PART, true);
  m.setUint32(446 + 12, size, true);
  m.setUint16(510, 0xaa55, true);
  disk.write(0, mbr);

  const boot = new Uint8Array(512);
  const v = new DataView(boot.buffer);
  boot.set([0xeb, 0x58, 0x90]);
  text(boot, 3, "FIRMLAB ");
  v.setUint16(11, 512, true);
  boot[13] = PER_CLUSTER;
  v.setUint16(14, RESERVED, true);
  boot[16] = 2; // FATs
  boot[21] = 0xf8;
  v.setUint16(24, 63, true);
  v.setUint16(26, 255, true);
  v.setUint32(28, PART, true);
  v.setUint32(32, size, true);
  v.setUint32(36, fat, true);
  v.setUint32(44, 2, true); // the root's first cluster
  v.setUint16(48, 1, true); // FSInfo
  v.setUint16(50, 6, true); // the copy of this sector
  boot[64] = 0x80;
  boot[66] = 0x29;
  v.setUint32(67, 0x4c424146, true);
  text(boot, 71, "FIRMLAB    FAT32   ");
  v.setUint16(510, 0xaa55, true);

  const info = new Uint8Array(512);
  const f = new DataView(info.buffer);
  f.setUint32(0, 0x41615252, true);
  f.setUint32(484, 0x61417272, true);
  f.setUint32(488, clusters - 1, true);
  f.setUint32(492, 3, true);
  f.setUint32(508, 0xaa550000, true);
  for (const at of [0, 6]) {
    disk.write(PART + at, boot);
    disk.write(PART + at + 1, info);
  }
  const table = new Uint8Array(512);
  const t = new DataView(table.buffer);
  t.setUint32(0, 0x0ffffff8, true);
  t.setUint32(4, 0x0fffffff, true);
  t.setUint32(8, 0x0fffffff, true);
  disk.write(PART + RESERVED, table);
  disk.write(PART + RESERVED + fat, table);
  const root = new Uint8Array(512);
  text(root, 0, "FIRMLAB    ");
  root[11] = 0x08;
  disk.write(PART + RESERVED + 2 * fat, root);
}

export interface CardFile {
  readonly name: string;
  readonly size: number;
  /** Its bytes, up to the limit asked for. */
  readonly bytes: Uint8Array;
}

/** The files of the root folder, as a computer would read them; null when there is no FAT32 volume. */
export function readFat32(disk: Sectors, limit = 32_768): CardFile[] | null {
  const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const start = view(disk.read(0)).getUint32(446 + 8, true);
  if (!start || start >= disk.count) return null;
  const boot = view(disk.read(start));
  if (boot.getUint16(510, true) !== 0xaa55 || boot.getUint16(11, true) !== 512) return null;
  const perCluster = boot.getUint8(13);
  const table = start + boot.getUint16(14, true);
  const data = table + boot.getUint8(16) * boot.getUint32(36, true);
  if (!perCluster) return null;
  const next = (c: number) => view(disk.read(table + Math.floor(c / 128))).getUint32((c % 128) * 4, true) & 0x0fffffff;
  const chain = (first: number, bytes: number): Uint8Array => {
    const out = new Uint8Array(bytes);
    let at = 0;
    // a damaged table must not go round for ever: no more clusters than the bytes need
    for (let c = first; c >= 2 && c < 0x0ffffff8 && at < bytes; c = next(c))
      for (let i = 0; i < perCluster && at < bytes; i++, at += 512) out.set(disk.read(data + (c - 2) * perCluster + i).subarray(0, bytes - at), at);
    return out;
  };
  const root = chain(boot.getUint32(44, true), perCluster * 512);
  const r = view(root);
  const files: CardFile[] = [];
  let long = "";
  for (let e = 0; e < root.length && root[e] !== 0; e += 32) {
    const attr = r.getUint8(e + 11);
    if (root[e] === 0xe5) {
      long = "";
    } else if (attr === 0x0f) {
      const part = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30].map((o) => r.getUint16(e + o, true));
      const end = part.indexOf(0);
      long = String.fromCharCode(...(end < 0 ? part : part.slice(0, end))) + long;
    } else {
      if ((attr & 0x18) === 0) {
        const cased = (from: number, to: number, bit: number) => {
          const s = String.fromCharCode(...root.subarray(e + from, e + to)).trimEnd();
          return r.getUint8(e + 12) & bit ? s.toLowerCase() : s;
        };
        const ext = cased(8, 11, 0x10);
        const size = r.getUint32(e + 28, true);
        const first = (r.getUint16(e + 20, true) << 16) | r.getUint16(e + 26, true);
        files.push({ name: long || cased(0, 8, 0x08) + (ext ? `.${ext}` : ""), size, bytes: chain(first, Math.min(size, limit)) });
      }
      long = "";
    }
  }
  return files;
}
