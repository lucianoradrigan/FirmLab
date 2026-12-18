// Etapa 23.2: a 4×4 matrix keypad. The program drives one row low at a time and reads the columns,
// which have pull-ups: a pressed key joins its row and its column, so that column reads what the
// row drives. A row that is not driven (an input) leaves its columns high.
export const KEYPAD_KEYS = [
  ["1", "2", "3", "A"],
  ["4", "5", "6", "B"],
  ["7", "8", "9", "C"],
  ["*", "0", "#", "D"],
] as const;

export type Key = (typeof KEYPAD_KEYS)[number][number];

export function keyPosition(key: Key): { row: number; col: number } {
  for (let row = 0; row < KEYPAD_KEYS.length; row++) {
    const col = (KEYPAD_KEYS[row] as readonly string[]).indexOf(key);
    if (col >= 0) return { row, col };
  }
  throw new Error(`no key ${key}`);
}

/** The four columns' levels for the rows' levels (0, 1, or null = not driven) and the key held. */
export function keypadColumns(rows: readonly (0 | 1 | null)[], pressed: Key | null): (0 | 1)[] {
  const cols: (0 | 1)[] = [1, 1, 1, 1];
  if (!pressed) return cols;
  const { row, col } = keyPosition(pressed);
  const level = rows[row];
  if (level === 0) cols[col] = 0;
  return cols;
}
