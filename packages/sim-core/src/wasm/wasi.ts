// Etapa 17.5: the few WASI (preview 1) calls a driver compiled with wasi-sdk makes: printf's
// fd_write to the lab console, the clock, exit. Anything else answers ENOSYS: the program runs
// with no files, no arguments and no environment, which is all a sensor lab needs.

const ESUCCESS = 0;
const EBADF = 8;
const ENOSYS = 52;
/** __WASI_FILETYPE_CHARACTER_DEVICE: stdout is a terminal, so wasi-libc flushes it per line. */
const CHARACTER_DEVICE = 2;

/** proc_exit: unwinds the program with its exit code. */
export class WasiExit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

export interface WasiHost {
  /** The instance's memory, once it exists. */
  memory(): WebAssembly.Memory;
  /** Bytes the program wrote to stdout (fd 1) or stderr (fd 2). */
  write(fd: 1 | 2, bytes: Uint8Array): void;
  /** The simulated clock, in milliseconds since the program started. */
  nowMs(): number;
}

type WasiFn = (...args: number[]) => number;

/** The wasi_snapshot_preview1 imports, for the names `wanted` (the module's own import list). */
export function wasiImports(host: WasiHost, wanted: readonly string[]): Record<string, WasiFn | ((...args: never[]) => number)> {
  const view = () => new DataView(host.memory().buffer);
  const known: Record<string, WasiFn | ((...args: never[]) => number)> = {
    fd_write(fd: number, iovs: number, count: number, written: number) {
      if (fd !== 1 && fd !== 2) return EBADF;
      const v = view();
      let total = 0;
      for (let i = 0; i < count; i++) {
        const ptr = v.getUint32(iovs + i * 8, true);
        const len = v.getUint32(iovs + i * 8 + 4, true);
        host.write(fd, new Uint8Array(host.memory().buffer, ptr, len).slice());
        total += len;
      }
      v.setUint32(written, total, true);
      return ESUCCESS;
    },
    fd_fdstat_get(fd: number, stat: number) {
      if (fd > 2) return EBADF;
      const v = view();
      for (let i = 0; i < 24; i++) v.setUint8(stat + i, 0);
      v.setUint8(stat, CHARACTER_DEVICE);
      return ESUCCESS;
    },
    fd_close: () => ESUCCESS,
    // ESPIPE: a terminal does not seek.
    fd_seek: () => 70,
    clock_time_get(_id: number, _precision: bigint, out: number) {
      view().setBigUint64(out, BigInt(Math.round(host.nowMs() * 1e6)), true);
      return ESUCCESS;
    },
    environ_sizes_get(count: number, size: number) {
      view().setUint32(count, 0, true);
      view().setUint32(size, 0, true);
      return ESUCCESS;
    },
    args_sizes_get(count: number, size: number) {
      view().setUint32(count, 0, true);
      view().setUint32(size, 0, true);
      return ESUCCESS;
    },
    environ_get: () => ESUCCESS,
    args_get: () => ESUCCESS,
    proc_exit(code: number): number {
      throw new WasiExit(code);
    },
  };
  const out: Record<string, WasiFn | ((...args: never[]) => number)> = {};
  for (const name of wanted) out[name] = known[name] ?? (() => ENOSYS);
  return out;
}
