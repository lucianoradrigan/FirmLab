import { bytesOf, type ChipRegister, type ChipTable } from "@firmlab/sim-core/parts";

// Línea P, P7.1: the Arduino program that talks to a chip of the student's own, written from its table.
// Only what the table's reader checked goes in: the names are constants' names, and the chip's name is one
// line of a comment. The same program for the Uno and the ESP32-S3, but for the bus's pins.

/** The boards it is written for, and how each one starts its bus. */
export const CHIP_BOARDS = { "arduino-uno-r3": "Wire.begin();", "esp32-s3-devkitc1": "Wire.begin(8, 9);                         // SDA y SCL" } as const;
export type ChipBoard = keyof typeof CHIP_BOARDS;

/** A chip to start from: a tank's level and temperature. */
export const CHIP_EXAMPLE: Readonly<Record<"en" | "es", ChipTable>> = {
  es: tank("Nivel de un estanque", "Nivel del agua", "Temperatura del agua", ["Siempre 0x5A: sirve para saber si es él", "0 dormido, 1 mide", "El nivel, en milímetros", "La temperatura, en 1/16 °C, con signo", "Avisa sobre este nivel, en milímetros"]),
  en: tank("Level of a tank", "Water level", "Water temperature", ["Always 0x5A: to know that it is there", "0 asleep, 1 measuring", "The level, in millimetres", "The temperature, in 1/16 °C, with its sign", "Warns above this level, in millimetres"]),
};

function tank(name: string, level: string, celsius: string, about: readonly [string, string, string, string, string]): ChipTable {
  return {
    format: "firmlab-chip",
    version: 1,
    name,
    address: "0x2A",
    registers: [
      { address: "0x00", name: "ID", about: about[0], reset: "0x5A" },
      { address: "0x01", name: "CTRL", about: about[1], access: "rw", mask: "0x01", reset: "0x01" },
      { address: "0x02", name: "LEVEL", about: about[2], bytes: 2, input: "level", lsb: 0.1 },
      { address: "0x04", name: "TEMP", about: about[3], bytes: 2, signed: true, input: "celsius", lsb: 0.0625 },
      { address: "0x06", name: "LIMIT", about: about[4], bytes: 2, access: "rw", reset: "0x05DC" },
    ],
    inputs: [
      { id: "level", name: level, unit: "cm", min: 0, max: 200, step: 0.5, start: 80 },
      { id: "celsius", name: celsius, unit: "°C", min: -10, max: 60, step: 0.5, start: 18 },
    ],
  };
}

const hex = (n: number, digits = 2): string => `0x${n.toString(16).toUpperCase().padStart(digits, "0")}`;
/** A number as C++ writes a float. */
const float = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
/** Decimals worth printing for steps of `lsb`. */
const digits = (lsb: number): number => Math.min(4, Math.max(0, Math.ceil(-Math.log10(Math.abs(lsb)))));

function reading(r: ChipRegister): string {
  const raw = r.signed ? `(${bytesOf(r) === 2 ? "int16_t" : "int8_t"})raw` : "raw";
  if (r.input === undefined && r.lsb === undefined) return r.signed ? `Serial.println(${raw});` : `Serial.println(raw, HEX);`;
  const lsb = r.lsb ?? 1;
  const offset = r.offset ? ` ${r.offset < 0 ? "-" : "+"} ${float(Math.abs(r.offset))}` : "";
  return `Serial.println(${raw} * ${float(lsb)}${offset}, ${digits(lsb)});`;
}

export function chipProgram(table: ChipTable, board: ChipBoard): string {
  const width = Math.max(...table.registers.map((r) => r.name.length));
  const call = (r: ChipRegister) => `REG_${r.name}, ${bytesOf(r)}, ${r.order === "lsb" ? "LSB_FIRST" : "MSB_FIRST"}`;
  const writable = table.registers.find((r) => r.access === "rw" && r.input === undefined);
  return `// ${table.name}: programa hecho por FirmLab desde su tabla de registros.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = ${hex(Number(table.address))};
${table.registers.map((r) => `const uint8_t REG_${r.name} = ${hex(Number(r.address))};${" ".repeat(width - r.name.length + 2)}// ${bytesOf(r) === 2 ? "2 bytes" : "1 byte"}, ${r.access === "rw" ? "se lee y se escribe" : "solo se lee"}`).join("\n")}
const bool MSB_FIRST = false, LSB_FIRST = true;

// Lee un registro de uno o dos bytes. false: el chip no contesta.
bool readChip(uint8_t reg, uint8_t count, bool lowFirst, uint16_t &value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, count) != count) return false;
  value = Wire.read();
  if (count == 2) value = lowFirst ? value | Wire.read() << 8 : value << 8 | Wire.read();
  return true;
}
bool writeChip(uint8_t reg, uint8_t count, bool lowFirst, uint16_t value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (count == 2) Wire.write(lowFirst ? value & 0xFF : value >> 8);
  Wire.write(count == 2 && lowFirst ? value >> 8 : value & 0xFF);
  return Wire.endTransmission() == 0;
}

void setup() {
  Serial.begin(115200);
  ${CHIP_BOARDS[board]}
${writable ? `  if (!writeChip(${call(writable)}, ${hex(Number(writable.reset ?? 0), bytesOf(writable) * 2)})) Serial.println(F("error: el chip no contesta"));\n` : ""}}

void loop() {
  uint16_t raw;
${table.registers
  .map(
    (r) => `  if (readChip(${call(r)}, raw)) {
    Serial.print(F("${r.name}: "));
    ${reading(r)}
  } else Serial.println(F("error: el chip no contesta"));`,
  )
  .join("\n")}
  delay(1000);
}
`;
}
