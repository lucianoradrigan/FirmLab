import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { appendI2cLog, EMPTY_I2C_LOG } from "@/domain/emulator/i2c-log";
import { initI18n } from "@/i18n/i18n";
import { I2cLog } from "./I2cLog";
import { TimingToggle } from "./TimingToggle";

beforeAll(async () => {
  await initI18n();
});

const log = appendI2cLog(EMPTY_I2C_LOG, [
  { at: 1.9, address: 0x68, op: "write", reg: null, ack: false, bytes: [] },
  { at: 12.5, address: 0x76, op: "write", reg: 0x74, ack: true, bytes: [0x74, 0x25] },
  { at: 22.5, address: 0x76, op: "read", reg: 0x1d, ack: true, bytes: [0x80] },
]);

describe("the I²C log and the timing switch (Etapa 18.6)", () => {
  it("shows each transaction with its status in words, and filters by device", async () => {
    render(<I2cLog log={log} names={{ 0x76: "BME688", 0x68: "BMI270" }} />);
    const rows = within(await screen.findByRole("list", { name: "I²C transactions" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toContain("NACK (no answer)");
    expect(rows[0]?.getAttribute("data-ack")).toBe("nack");
    expect(rows[1]?.textContent).toContain("reg 0x74");
    expect(rows[1]?.textContent).toContain("25");
    await userEvent.selectOptions(screen.getByLabelText("Device"), "BME688 (0x76)");
    expect(within(screen.getByRole("list", { name: "I²C transactions" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText(/3 transactions, 1 NACK/)).toBeTruthy();
  });

  it("switches between real and ideal times and explains each", async () => {
    const onMode = vi.fn();
    const { rerender } = render(<TimingToggle mode="real" onMode={onMode} />);
    expect(await screen.findByText(/measured on a real board/)).toBeTruthy();
    await userEvent.click(screen.getByLabelText("Ideal times (no waiting)"));
    expect(onMode).toHaveBeenCalledWith("ideal");
    rerender(<TimingToggle mode="ideal" onMode={onMode} />);
    expect(screen.getByText(/Everything happens at once/)).toBeTruthy();
  });
});
