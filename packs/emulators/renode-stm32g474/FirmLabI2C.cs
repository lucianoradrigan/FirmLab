//
// FirmLab (MIT): the STM32G474's I2C controller in master mode, for Renode. The sensors are not
// here: each transaction goes to the FirmLab device server (packages/sim-core/src/devices), the
// same process and the same models the ESP32-S3 uses in QEMU, with Renode's virtual time.
//
// Etapa 27B.2. Source of the registers and their behaviour: RM0440 (STM32G4 reference manual),
// chapter 39 "Inter-integrated circuit interface (I2C)": 39.4.9 "I2C controller mode" (the CR2
// fields START, STOP, NBYTES, RELOAD, AUTOEND; TXIS, RXNE, TC, TCR; a NACK sets NACKF and sends
// a STOP whatever AUTOEND says), 39.4.6 "I2C reset", 39.4.10 (the TIMINGR configuration
// examples) and 39.9 "I2C registers" (offsets, reset values). Cited, not copied.
//
// What is modelled: CR1 (PE and the interrupt enables), CR2, TIMINGR (the bus time of each
// byte), ISR, ICR, RXDR and TXDR; the event and error interrupts. Not modelled: slave mode,
// 10-bit addresses, SMBus/PEC, DMA requests, the analog and digital filters, clock stretching.
//
// The device server's frames (devices/frames.ts): request u8 op, u8 bus, u16 length, u64 ns,
// payload; reply u8 status, u8 n, u16 length, payload, then n (pin, level) pairs.
//
using System;
using System.Net.Sockets;
using Antmicro.Renode.Core;
using Antmicro.Renode.Logging;
using Antmicro.Renode.Peripherals.Bus;
using Antmicro.Renode.Time;

namespace Antmicro.Renode.Peripherals.I2C
{
    public class FirmLabI2C : IDoubleWordPeripheral, IKnownSize
    {
        public FirmLabI2C(IMachine machine, int bus = 1, long i2cClockHz = 170000000)
        {
            this.machine = machine;
            this.bus = (byte)bus;
            this.clockHz = i2cClockHz;
            EventInterrupt = new GPIO();
            ErrorInterrupt = new GPIO();
            Reset();
        }

        public GPIO EventInterrupt { get; }
        public GPIO ErrorInterrupt { get; }
        public long Size => 0x400;

        /// <summary>Called from the monitor by the bridge once the device server is listening.</summary>
        public void ConnectDeviceServer(string path)
        {
            try
            {
                socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
                socket.Connect(new UnixDomainSocketEndPoint(path));
                Call(OpHello, new byte[0]);
            }
            catch(Exception e)
            {
                this.Log(LogLevel.Warning, "FirmLab device server not reachable at {0}: {1}", path, e.Message);
                socket = null;
            }
        }

        /// <summary>C3.3: from now on, the device server hears the time every `ms` of virtual time, bus or
        /// no bus: a part beside the board (an arm's servos) keeps moving. Asked for once.</summary>
        public void TellTime(int ms)
        {
            if(telling || ms < 1)
            {
                return;
            }
            telling = true;
            Tick(TimeInterval.FromMilliseconds((ulong)ms));
        }

        private void Tick(TimeInterval every)
        {
            machine.ScheduleAction(every, _ =>
            {
                if(socket == null)
                {
                    return;
                }
                Call(OpTime, new byte[0]);
                Tick(every);
            });
        }

        public void Reset()
        {
            cr1 = 0;
            cr2 = 0;
            oar1 = 0;
            oar2 = 0;
            timingr = 0;
            timeoutr = 0;
            isr = IsrTxe;
            rxdr = 0;
            txdr = 0;
            txFull = false;
            state = State.Idle;
            generation++;
            Update();
        }

        public uint ReadDoubleWord(long offset)
        {
            switch(offset)
            {
                case 0x00: return cr1;
                case 0x04: return cr2;
                case 0x08: return oar1;
                case 0x0C: return oar2;
                case 0x10: return timingr;
                case 0x14: return timeoutr;
                case 0x18: return isr;
                case 0x20: return 0;
                case 0x24:
                {
                    var value = rxdr;
                    if((isr & IsrRxne) != 0)
                    {
                        isr &= ~IsrRxne;
                        Update();
                        AfterByteRead();
                    }
                    return value;
                }
                case 0x28: return txdr;
                default:
                    this.Log(LogLevel.Warning, "Read from an unmodelled offset 0x{0:X}", offset);
                    return 0;
            }
        }

        public void WriteDoubleWord(long offset, uint value)
        {
            switch(offset)
            {
                case 0x00:
                    var wasOn = (cr1 & Cr1Pe) != 0;
                    cr1 = value;
                    if(wasOn && (cr1 & Cr1Pe) == 0)
                    {
                        // Reset by PE (39.4.6): PE low clears the state machine and the flags.
                        isr = IsrTxe;
                        txFull = false;
                        state = State.Idle;
                        generation++;
                    }
                    Update();
                    break;
                case 0x04:
                    cr2 = value & ~(Cr2Start | Cr2Stop);
                    if((value & Cr2Start) != 0)
                    {
                        Start();
                    }
                    else if((value & Cr2Stop) != 0 && state == State.Waiting)
                    {
                        Stop();
                    }
                    break;
                case 0x08: oar1 = value; break;
                case 0x0C: oar2 = value; break;
                case 0x10: timingr = value; break;
                case 0x14: timeoutr = value; break;
                case 0x18:
                    // TXE can be set by software to flush TXDR (39.9, I2C_ISR).
                    if((value & IsrTxe) != 0)
                    {
                        isr |= IsrTxe;
                        txFull = false;
                    }
                    break;
                case 0x1C:
                    isr &= ~(value & (IcrAddr | IcrNack | IcrStop | IcrBerr | IcrArlo | IcrOvr));
                    if((value & IcrStop) != 0)
                    {
                        isr &= ~IsrBusy;
                    }
                    Update();
                    break;
                case 0x28:
                    txdr = value & 0xFF;
                    txFull = true;
                    isr &= ~(IsrTxe | IsrTxis);
                    Update();
                    if(state == State.WantByte)
                    {
                        SendByte();
                    }
                    break;
                default:
                    this.Log(LogLevel.Warning, "Write to an unmodelled offset 0x{0:X}: 0x{1:X}", offset, value);
                    break;
            }
        }

        // ---- the master state machine (RM0440, 39.4.9) ----

        private void Start()
        {
            if((cr1 & Cr1Pe) == 0)
            {
                return;
            }
            isr &= ~(IsrTc | IsrTcr);
            isr |= IsrBusy;
            remaining = (int)((cr2 >> 16) & 0xFF);
            reading = (cr2 & Cr2RdWrn) != 0;
            address = (byte)((cr2 >> 1) & 0x7F);
            state = State.Address;
            Update();
            // START and the address byte with its ACK bit.
            After(10, () =>
            {
                var status = Call(OpStart, new byte[] { address, (byte)(reading ? 1 : 0), 0xFF, 0xFF }, out _);
                if(status != StatusOk)
                {
                    Nack();
                    return;
                }
                if(reading)
                {
                    ReceiveByte();
                }
                else
                {
                    NextWrite();
                }
            });
        }

        private void NextWrite()
        {
            if(remaining > 0)
            {
                state = State.WantByte;
                if(txFull)
                {
                    SendByte();
                }
                else
                {
                    isr |= IsrTxis;
                    Update();
                }
                return;
            }
            EndOfTransfer();
        }

        private void SendByte()
        {
            var b = (byte)txdr;
            txFull = false;
            isr |= IsrTxe;
            state = State.Shifting;
            After(9, () =>
            {
                var status = Call(OpWrite, new byte[] { b }, out _);
                remaining--;
                if(status != StatusOk)
                {
                    Nack();
                    return;
                }
                NextWrite();
            });
        }

        private void ReceiveByte()
        {
            state = State.Shifting;
            // The master NACKs the last byte before a STOP or a repeated START (39.4.9).
            var last = remaining == 1 && (cr2 & Cr2Reload) == 0;
            After(9, () =>
            {
                Call(OpRead, new byte[] { 1, (byte)(last ? 1 : 0) }, out var data);
                rxdr = data.Length > 0 ? data[0] : 0xFFu;
                remaining--;
                state = State.WantRead;
                isr |= IsrRxne;
                Update();
            });
        }

        private void AfterByteRead()
        {
            if(state != State.WantRead)
            {
                return;
            }
            if(remaining > 0)
            {
                ReceiveByte();
            }
            else
            {
                EndOfTransfer();
            }
        }

        private void EndOfTransfer()
        {
            if((cr2 & Cr2Reload) != 0)
            {
                // TCR: the software writes a new NBYTES and the transfer goes on.
                isr |= IsrTcr;
                state = State.Reload;
                Update();
                return;
            }
            if((cr2 & Cr2Autoend) != 0)
            {
                Stop();
                return;
            }
            isr |= IsrTc;
            state = State.Waiting;
            Update();
        }

        private void Stop()
        {
            state = State.Stopping;
            isr &= ~IsrTc;
            After(1, () =>
            {
                Call(OpStop, new byte[0], out _);
                state = State.Idle;
                isr |= IsrStopf;
                isr &= ~IsrBusy;
                Update();
            });
        }

        private void Nack()
        {
            // A NACK sets NACKF and the controller sends a STOP itself, whatever AUTOEND says.
            isr |= IsrNackf;
            Update();
            Stop();
        }

        private void Update()
        {
            var ev = ((isr & IsrTxis) != 0 && (cr1 & Cr1Txie) != 0)
                || ((isr & IsrRxne) != 0 && (cr1 & Cr1Rxie) != 0)
                || ((isr & IsrNackf) != 0 && (cr1 & Cr1Nackie) != 0)
                || ((isr & IsrStopf) != 0 && (cr1 & Cr1Stopie) != 0)
                || ((isr & (IsrTc | IsrTcr)) != 0 && (cr1 & Cr1Tcie) != 0);
            var err = (isr & (IsrBerr | IsrArlo | IsrOvr)) != 0 && (cr1 & Cr1Errie) != 0;
            EventInterrupt.Set(ev);
            ErrorInterrupt.Set(err);
        }

        /// <summary>Runs `action` after `bits` SCL periods of the bus TIMINGR configures.</summary>
        private void After(int bits, Action action)
        {
            var mine = generation;
            var presc = ((timingr >> 28) & 0xF) + 1;
            var period = ((timingr & 0xFF) + 1 + ((timingr >> 8) & 0xFF) + 1) * presc;
            // 39.4.10: a period of SCLL+1 + SCLH+1 prescaled I2CCLK ticks (plus the synchronisation,
            // left out). An unset TIMINGR (0) would be 2 ticks: 100 kHz then, the standard mode.
            var bitNs = timingr == 0 ? 10000.0 : period * 1000000000.0 / clockHz;
            var ns = (ulong)bitNs * (ulong)bits;
            machine.ScheduleAction(TimeInterval.FromMicroseconds(Math.Max(1UL, ns / 1000)), _ =>
            {
                if(mine == generation)
                {
                    action();
                }
            });
        }

        // ---- the device server ----

        private int Call(byte op, byte[] payload)
        {
            return Call(op, payload, out _);
        }

        private int Call(byte op, byte[] payload, out byte[] reply)
        {
            reply = new byte[0];
            if(socket == null)
            {
                return StatusNone;
            }
            var ns = (ulong)(machine.ElapsedVirtualTime.TimeElapsed.TotalMicroseconds * 1000);
            var frame = new byte[12 + payload.Length];
            frame[0] = op;
            frame[1] = bus;
            frame[2] = (byte)(payload.Length & 0xFF);
            frame[3] = (byte)(payload.Length >> 8);
            for(var i = 0; i < 8; i++)
            {
                frame[4 + i] = (byte)(ns >> (8 * i));
            }
            Array.Copy(payload, 0, frame, 12, payload.Length);
            try
            {
                socket.Send(frame);
                var head = ReadExact(4);
                var n = head[2] | (head[3] << 8);
                reply = ReadExact(n);
                // C3.13: the server tells a line's change (the RC522's IRQ) once, to whoever asks next. SPI1 owns them.
                // By name: Renode compiles each file apart, so this one does not know the class FirmLabSPI.
                var pins = ReadExact(2 * head[1]);
                if(pins.Length > 0 && machine.TryGetByName("sysbus.spi1", out IPeripheral spi))
                {
                    spi.GetType().GetMethod("DrivePins")?.Invoke(spi, new object[] { pins });
                }
                return head[0];
            }
            catch(Exception e)
            {
                this.Log(LogLevel.Warning, "FirmLab device server went away: {0}", e.Message);
                socket = null;
                return StatusNone;
            }
        }

        private byte[] ReadExact(int n)
        {
            var buffer = new byte[n];
            var got = 0;
            while(got < n)
            {
                var r = socket.Receive(buffer, got, n - got, SocketFlags.None);
                if(r <= 0)
                {
                    throw new Exception("closed");
                }
                got += r;
            }
            return buffer;
        }

        private bool telling;

        private enum State { Idle, Address, WantByte, Shifting, WantRead, Reload, Waiting, Stopping }

        private readonly IMachine machine;
        private readonly byte bus;
        private readonly long clockHz;
        private Socket socket;
        private uint cr1, cr2, oar1, oar2, timingr, timeoutr, isr, rxdr, txdr;
        private bool txFull, reading;
        private byte address;
        private int remaining;
        private State state;
        private int generation;

        private const byte OpHello = 0, OpStart = 1, OpWrite = 2, OpRead = 3, OpStop = 4, OpTime = 7;
        private const int StatusOk = 0, StatusNone = 0xFF;

        private const uint Cr1Pe = 1u << 0, Cr1Txie = 1u << 1, Cr1Rxie = 1u << 2, Cr1Nackie = 1u << 4,
            Cr1Stopie = 1u << 5, Cr1Tcie = 1u << 6, Cr1Errie = 1u << 7;
        private const uint Cr2RdWrn = 1u << 10, Cr2Start = 1u << 13, Cr2Stop = 1u << 14, Cr2Reload = 1u << 24,
            Cr2Autoend = 1u << 25;
        private const uint IsrTxe = 1u << 0, IsrTxis = 1u << 1, IsrRxne = 1u << 2, IsrNackf = 1u << 4,
            IsrStopf = 1u << 5, IsrTc = 1u << 6, IsrTcr = 1u << 7, IsrBerr = 1u << 8, IsrArlo = 1u << 9,
            IsrOvr = 1u << 10, IsrBusy = 1u << 15;
        private const uint IcrAddr = 1u << 3, IcrNack = 1u << 4, IcrStop = 1u << 5, IcrBerr = 1u << 8,
            IcrArlo = 1u << 9, IcrOvr = 1u << 10;
    }
}
