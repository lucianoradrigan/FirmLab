/** A memory size from an MCU pack (in KB), in the largest unit that keeps it whole: 512 KB, 512 MB, 1 GB. */
export type MemorySize = { readonly unit: "kb" | "mb" | "gb"; readonly value: number };

export function memorySize(kb: number): MemorySize {
  if (kb >= 1024 * 1024 && kb % (1024 * 1024) === 0) return { unit: "gb", value: kb / (1024 * 1024) };
  if (kb >= 1024 && kb % 1024 === 0) return { unit: "mb", value: kb / 1024 };
  return { unit: "kb", value: kb };
}
