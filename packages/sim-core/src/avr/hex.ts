// Intel HEX (what avr-gcc and PlatformIO write for the Arduino Uno) → the AVR's program memory.
// Record types 00 (data), 01 (end), 02 (extended segment address) and 04 (extended linear
// address); the checksum of every record is checked.

/** The program memory, as avr8js wants it: 16-bit words, little-endian, the rest erased (0xFFFF). */
export function parseIntelHex(text: string, flashBytes = 32 * 1024): Uint16Array {
  const bytes = new Uint8Array(flashBytes).fill(0xff);
  let base = 0;
  let ended = false;
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || ended) return;
    if (!line.startsWith(":") || line.length < 11 || line.length % 2 === 0)
      throw new Error(`hex line ${index + 1}: not an Intel HEX record`);
    const record = Uint8Array.from(line.slice(1).match(/../g) ?? [], (h) => Number.parseInt(h, 16));
    const [count = 0, high = 0, low = 0, type = 0] = record;
    if (record.length !== count + 5) throw new Error(`hex line ${index + 1}: length does not match its count`);
    if (record.reduce((sum, b) => (sum + b) & 0xff, 0) !== 0) throw new Error(`hex line ${index + 1}: bad checksum`);
    const data = record.subarray(4, 4 + count);
    if (type === 0) {
      const at = base + ((high << 8) | low);
      if (at + count > flashBytes) throw new Error(`hex line ${index + 1}: past the end of flash`);
      bytes.set(data, at);
    } else if (type === 1) {
      ended = true;
    } else if (type === 2) {
      base = (((data[0] ?? 0) << 8) | (data[1] ?? 0)) << 4;
    } else if (type === 4) {
      base = (((data[0] ?? 0) << 8) | (data[1] ?? 0)) << 16;
    }
  });
  if (!ended) throw new Error("hex: no end-of-file record");
  return new Uint16Array(bytes.buffer);
}
