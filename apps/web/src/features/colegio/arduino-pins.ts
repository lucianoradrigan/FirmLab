// Etapa 24.3: the Uno's pins as the Arduino board prints them (Colegio never sees PB5 or PC0):
// PD0…PD7 are 0…7, PB0…PB5 are 8…13 and PC0…PC5 are A0…A5.
export function arduinoPin(pin: string): string {
  const m = /^P([BCD])([0-7])$/.exec(pin);
  if (!m?.[1] || !m[2]) return pin;
  const bit = Number(m[2]);
  if (m[1] === "D") return String(bit);
  if (m[1] === "B") return String(8 + bit);
  return `A${bit}`;
}
