import type { EmulatorAdapter, Playback } from "@firmlab/sim-core";
import { UartLink, type UartLinkState, type UartSide } from "@firmlab/sim-core/serial";
import type { UartLinkPlan } from "@/domain/connections/uart-links";

// Línea T, T3.5: the wires between the project's running boards. Each board's session joins when it
// starts; what it sends by a wired port goes to the board at the other end, through sim-core's line.

interface Session {
  readonly adapter: EmulatorAdapter;
  readonly playback: Playback;
}

const other = (side: UartSide): UartSide => (side === "a" ? "b" : "a");

export class UartHub {
  private links = new Map<string, { plan: UartLinkPlan; link: UartLink }>();
  private readonly sessions = new Map<string, Session>();

  /** The project's wires, as they are now: a link that changed starts its count again. */
  setPlans(plans: readonly UartLinkPlan[]): void {
    const next = new Map<string, { plan: UartLinkPlan; link: UartLink }>();
    for (const plan of plans) {
      const had = this.links.get(plan.key);
      if (had && JSON.stringify(had.plan) === JSON.stringify(plan)) next.set(plan.key, had);
      else {
        const link = new UartLink();
        next.set(plan.key, { plan, link });
        for (const side of ["a", "b"] as const) this.join(plan, link, side);
      }
    }
    this.links = next;
  }

  private join(plan: UartLinkPlan, link: UartLink, side: UartSide): void {
    const board = plan[side];
    const port = side === "a" ? plan.portA : plan.portB;
    const session = this.sessions.get(board);
    if (!session || !port) return;
    session.adapter.openUart(port, true);
    link.attach(side, {
      format: () => session.adapter.uarts().get(port) ?? null,
      now: () => session.playback.now(performance.now()),
      receive: (bytes) => session.adapter.uartReceive(port, bytes),
      // The Arduino core runs the USART in double speed: 8 samples per bit.
      oversampling: board === "arduino-uno-r3" ? 8 : 16,
    });
  }

  /** A new run of a board, before its program starts. */
  start(board: string, session: Session): void {
    this.sessions.set(board, session);
    for (const { plan, link } of this.links.values()) for (const side of ["a", "b"] as const) if (plan[side] === board) this.join(plan, link, side);
    session.adapter.onUartTx(({ port, bytes }) => {
      for (const { plan, link } of this.links.values())
        for (const side of ["a", "b"] as const) {
          const reaches = side === "a" ? plan.ab : plan.ba;
          if (reaches && plan[side] === board && (side === "a" ? plan.portA : plan.portB) === port) link.send(side, bytes);
        }
    });
  }

  stop(board: string): void {
    if (!this.sessions.delete(board)) return;
    for (const { plan, link } of this.links.values()) for (const side of ["a", "b"] as const) if (plan[side] === board) link.attach(side, null);
  }

  running(plan: UartLinkPlan): Readonly<Record<UartSide, boolean>> {
    return { a: this.sessions.has(plan.a), b: this.sessions.has(plan.b) };
  }

  /** C3.2: the running boards whose emulator is from before their second port: nothing would arrive. */
  outdated(plan: UartLinkPlan): readonly string[] {
    return (["a", "b"] as const).flatMap((side) => {
      const support = this.sessions.get(plan[side])?.adapter.peripherals();
      const port = side === "a" ? plan.portA : plan.portB;
      return support && Object.keys(support).length > 0 && (port === "uart1" || port === "usart1") && (support[port] ?? "missing") === "missing" ? [plan[side]] : [];
    });
  }

  state(key: string): UartLinkState | null {
    return this.links.get(key)?.link.state() ?? null;
  }

  /** Whether both programs opened their ports with formats that understand each other, or null. */
  formats(plan: UartLinkPlan) {
    const of = (side: UartSide) => this.sessions.get(plan[side])?.adapter.uarts().get(side === "a" ? plan.portA : plan.portB) ?? null;
    return { a: of("a"), b: of(other("a")) };
  }
}
