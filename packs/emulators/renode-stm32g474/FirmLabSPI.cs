//
// FirmLab (MIT): the STM32G474's SPI controller in master mode, for Renode. The parts are not here:
// each frame goes to the FirmLab device server (packages/sim-core/src/devices), the same process
// and the same models as the ESP32-S3's GPSPI in QEMU (the ST7789 display, the RC522 reader, the
// MCP3008 ADC), with Renode's virtual time.
//
// Etapa 27B.3. Source: RM0440 (STM32G4 reference manual), chapter 42 "Serial peripheral interface /
// integrated interchip sound (SPI/I2S)": 42.5.2 (master and slave), 42.5.9 "Data transmission and
// reception procedures" (the 32-bit TXFIFO and RXFIFO, FRXTH and data packing: a 16-bit access to
// DR moves two 8-bit frames), 42.5.10 "SPI status flags" (TXE, RXNE, BSY, FTLVL, FRLVL, OVR) and
// 42.9 "SPI and I2S registers". Cited, not copied.
//
// Chip-selects and a display's D/C are GPIOs on the NUCLEO, as STM32duino and the libraries drive
// them. Bus hooks on the writes to GPIOA..D's MODER, ODR, BSRR and BRR (RM0440 9.4) keep a copy of
// the output levels, and each change goes to the server at once, as pin port*16+n (PA0 = 0,
// PB6 = 22): a chip-select pulse between two transfers is an edge the parts see. Not modelled:
// slave mode, the hardware NSS output, CRC, TI mode, I2S, DMA requests.
//
using System;
using System.Collections.Generic;
using System.Net.Sockets;
using Antmicro.Renode.Core;
using Antmicro.Renode.Logging;
using Antmicro.Renode.Peripherals;
using Antmicro.Renode.Peripherals.Bus;
using Antmicro.Renode.Time;

namespace Antmicro.Renode.Peripherals.SPI
{
    public class FirmLabSPI : IDoubleWordPeripheral, IWordPeripheral, IBytePeripheral, IKnownSize
    {
        public FirmLabSPI(IMachine machine, int bus = 1, long pclkHz = 170000000)
        {
            this.machine = machine;
            this.bus = (byte)bus;
            this.pclkHz = pclkHz;
            sysbus = machine.GetSystemBus(this);
            IRQ = new GPIO();
            Reset();
        }

        public GPIO IRQ { get; }
        public long Size => 0x400;

        /// <summary>Called from the monitor by the bridge once the device server is listening.</summary>
        public void ConnectDeviceServer(string path)
        {
            try
            {
                socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
                socket.Connect(new UnixDomainSocketEndPoint(path));
                Call(OpHello, new byte[0], out _);
                for(var port = 0; port < Ports; port++)
                {
                    var basis = GpioBase + (ulong)port * 0x400;
                    moder[port] = sysbus.ReadDoubleWord(basis + 0x00);
                    odr[port] = sysbus.ReadDoubleWord(basis + 0x14) & 0xFFFF;
                    var p = port;
                    foreach(var offset in new ulong[] { 0x00, 0x14, 0x18, 0x28 })
                    {
                        var o = offset;
                        foreach(var width in new[] { SysbusAccessWidth.DoubleWord, SysbusAccessWidth.Word })
                        {
                            sysbus.AddWatchpointHook(basis + o, width, Access.Write, (cpu, address, w, value) => GpioWrite(p, o, (uint)value));
                        }
                    }
                }
                SendGpio();
            }
            catch(Exception e)
            {
                this.Log(LogLevel.Warning, "FirmLab device server not reachable at {0}: {1}", path, e.Message);
                socket = null;
            }
        }

        public void Reset()
        {
            cr1 = 0;
            cr2 = 0x0700; // DS = 8 bits (42.9)
            crcpr = 7;
            tx.Clear();
            rx.Clear();
            overrun = false;
            shifting = false;
            generation++;
            Update();
        }

        // ---- registers ----

        public uint ReadDoubleWord(long offset) => offset == 0x0C ? ReadData(2) : ReadRegister(offset);
        public ushort ReadWord(long offset) => (ushort)(offset == 0x0C ? ReadData(2) : ReadRegister(offset));
        public byte ReadByte(long offset) => (byte)(offset == 0x0C ? ReadData(1) : ReadRegister(offset));

        public void WriteDoubleWord(long offset, uint value)
        {
            if(offset == 0x0C) WriteData(value, 2); else WriteRegister(offset, value);
        }

        public void WriteWord(long offset, ushort value)
        {
            if(offset == 0x0C) WriteData(value, 2); else WriteRegister(offset, value);
        }

        public void WriteByte(long offset, byte value)
        {
            if(offset == 0x0C) WriteData(value, 1); else WriteRegister(offset, value);
        }

        private uint ReadRegister(long offset)
        {
            switch(offset)
            {
                case 0x00: return cr1;
                case 0x04: return cr2;
                case 0x08: return Status();
                case 0x10: return crcpr;
                case 0x14: case 0x18: case 0x1C: case 0x20: return 0;
                default:
                    this.Log(LogLevel.Warning, "Read from an unmodelled offset 0x{0:X}", offset);
                    return 0;
            }
        }

        private void WriteRegister(long offset, uint value)
        {
            switch(offset)
            {
                case 0x00:
                    var wasOn = (cr1 & Cr1Spe) != 0;
                    cr1 = value & 0xFFFF;
                    if(wasOn && (cr1 & Cr1Spe) == 0)
                    {
                        // SPE low stops the controller; the FIFOs keep nothing for the next frame.
                        tx.Clear();
                        shifting = false;
                        generation++;
                    }
                    else if(!wasOn && (cr1 & Cr1Spe) != 0)
                    {
                        Shift();
                    }
                    Update();
                    break;
                case 0x04: cr2 = value & 0x7FFF; Update(); break;
                case 0x08:
                    // OVR is cleared by reading DR then SR (42.5.10); a write does nothing else.
                    break;
                case 0x10: crcpr = value & 0xFFFF; break;
                default:
                    this.Log(LogLevel.Warning, "Write to an unmodelled offset 0x{0:X}: 0x{1:X}", offset, value);
                    break;
            }
        }

        private uint Status()
        {
            var sr = 0u;
            if(tx.Count <= 2) sr |= SrTxe;        // TXE: TXFIFO at most half full
            if(rx.Count >= RxThreshold) sr |= SrRxne;
            if(overrun) sr |= SrOvr;
            if(shifting || tx.Count > 0) sr |= SrBsy;
            sr |= (uint)Math.Min(3, (tx.Count + 1) / 2) << 11; // FTLVL in quarters of 32 bits
            sr |= (uint)Math.Min(3, (rx.Count + 1) / 2) << 9;  // FRLVL
            if(sawDrRead)
            {
                overrun = false; // DR then SR clears OVR
                sawDrRead = false;
            }
            return sr;
        }

        private int FrameBytes => ((cr2 >> 8) & 0xF) + 1 > 8 ? 2 : 1;
        private int RxThreshold => (cr2 & Cr2Frxth) != 0 || FrameBytes == 2 ? FrameBytes : 2;

        private uint ReadData(int width)
        {
            uint value = 0;
            for(var i = 0; i < width && rx.Count > 0; i++)
            {
                value |= (uint)rx.Dequeue() << (8 * i);
            }
            sawDrRead = true;
            Update();
            return value;
        }

        private void WriteData(uint value, int width)
        {
            for(var i = 0; i < width && tx.Count < 4; i++)
            {
                tx.Enqueue((byte)(value >> (8 * i)));
            }
            Update();
            Shift();
        }

        // ---- the shift register ----

        private void Shift()
        {
            if(shifting || tx.Count == 0 || (cr1 & Cr1Spe) == 0 || (cr1 & Cr1Mstr) == 0)
            {
                return;
            }
            var frame = Math.Min(FrameBytes, tx.Count);
            var bytes = new byte[frame];
            for(var i = 0; i < frame; i++)
            {
                bytes[i] = tx.Dequeue();
            }
            shifting = true;
            Update();
            // 42.9, CR1.BR: SCK = PCLK / 2^(BR+1).
            var divider = 2L << (int)((cr1 >> 3) & 7);
            var ns = (ulong)(8 * frame * divider * 1000000000L / pclkHz);
            var mine = generation;
            machine.ScheduleAction(TimeInterval.FromMicroseconds(Math.Max(1UL, ns / 1000)), _ =>
            {
                if(mine != generation)
                {
                    return;
                }
                var miso = Exchange(bytes);
                foreach(var b in miso)
                {
                    if(rx.Count < 4) rx.Enqueue(b); else overrun = true;
                }
                shifting = false;
                Update();
                Shift();
            });
        }

        private byte[] Exchange(byte[] mosi)
        {
            var lsbFirst = (cr1 & Cr1Lsbfirst) != 0;
            var wire = lsbFirst ? Reverse(mosi) : mosi;
            byte[] miso;
            if((posted & (1 << bus)) != 0)
            {
                // Only a write-only part is selected (the display): no reply to wait for.
                Post(wire);
                miso = new byte[mosi.Length];
                for(var i = 0; i < miso.Length; i++) miso[i] = 0xFF;
                return miso;
            }
            Flush();
            if(Call(OpSpiXfer, wire, out miso) != StatusOk || miso.Length != mosi.Length)
            {
                miso = new byte[mosi.Length];
                for(var i = 0; i < miso.Length; i++) miso[i] = 0xFF;
            }
            return lsbFirst ? Reverse(miso) : miso;
        }

        private static byte[] Reverse(byte[] data)
        {
            var o = new byte[data.Length];
            for(var i = 0; i < data.Length; i++)
            {
                var b = data[i];
                var r = 0;
                for(var k = 0; k < 8; k++) r |= ((b >> k) & 1) << (7 - k);
                o[i] = (byte)r;
            }
            return o;
        }

        private void Update()
        {
            var irq = ((cr2 & Cr2Txeie) != 0 && tx.Count <= 2)
                || ((cr2 & Cr2Rxneie) != 0 && rx.Count >= RxThreshold)
                || ((cr2 & Cr2Errie) != 0 && overrun);
            IRQ.Set(irq);
        }

        // ---- GPIO levels: the chip-selects and D/C ----

        /// <summary>A write to a GPIO port's MODER, ODR, BSRR or BRR (RM0440 9.4): the new levels.</summary>
        private void GpioWrite(int port, ulong offset, uint value)
        {
            switch(offset)
            {
                case 0x00: moder[port] = value; break;
                case 0x14: odr[port] = value & 0xFFFF; break;
                case 0x18: odr[port] = (odr[port] | (value & 0xFFFF)) & ~(value >> 16); break; // BSRR: set wins
                case 0x28: odr[port] &= ~(value & 0xFFFF); break;
            }
            SendGpio();
        }

        /// <summary>Sends the output levels of the general-purpose outputs when they changed.</summary>
        private void SendGpio()
        {
            if(socket == null)
            {
                return;
            }
            ulong outBits = 0, enable = 0;
            for(var port = 0; port < Ports; port++)
            {
                for(var n = 0; n < 16; n++)
                {
                    if(((moder[port] >> (2 * n)) & 3) != 1)
                    {
                        continue; // not a general-purpose output (RM0440 9.4.1)
                    }
                    var pin = port * 16 + n;
                    enable |= 1UL << pin;
                    if(((odr[port] >> n) & 1) != 0) outBits |= 1UL << pin;
                }
            }
            if(outBits != lastOut || enable != lastEnable)
            {
                lastOut = outBits;
                lastEnable = enable;
                Flush();
                var payload = new byte[16];
                for(var i = 0; i < 8; i++)
                {
                    payload[i] = (byte)(outBits >> (8 * i));
                    payload[8 + i] = (byte)(enable >> (8 * i));
                }
                if(Call(OpGpio, payload, out var reply) == StatusOk && reply.Length > 0)
                {
                    posted = reply[0];
                }
            }
        }

        // ---- the device server ----

        /// <summary>Posted bytes wait here and go in one frame: before any other request.</summary>
        private void Post(byte[] data)
        {
            postBuffer.AddRange(data);
            if(postBuffer.Count >= 256)
            {
                Flush();
            }
        }

        private void Flush()
        {
            if(postBuffer.Count == 0 || socket == null)
            {
                return;
            }
            var data = postBuffer.ToArray();
            postBuffer.Clear();
            Send(OpSpiPost, data);
        }

        private void Send(byte op, byte[] payload)
        {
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
            socket.Send(frame);
        }

        private int Call(byte op, byte[] payload, out byte[] reply)
        {
            reply = new byte[0];
            if(socket == null)
            {
                return StatusNone;
            }
            try
            {
                Send(op, payload);
                var head = ReadExact(4);
                reply = ReadExact(head[2] | (head[3] << 8));
                DrivePins(ReadExact(2 * head[1]));
                return head[0];
            }
            catch(Exception e)
            {
                this.Log(LogLevel.Warning, "FirmLab device server went away: {0}", e.Message);
                socket = null;
                return StatusNone;
            }
        }

        /// <summary>C3.6: a part's output lines (the RC522's IRQ on D2, PA10), as (pin, level) pairs, into
        /// the GPIO ports, whose lines go on to EXTI. From the first one, the server hears the time every
        /// millisecond: the card answers with no traffic on the bus, and the line must fall by itself.</summary>
        private void DrivePins(byte[] pins)
        {
            for(var i = 0; i + 1 < pins.Length; i += 2)
            {
                var name = "sysbus.gpioPort" + (char)('A' + pins[i] / 16);
                if(machine.TryGetByName(name, out IPeripheral port) && port is IGPIOReceiver receiver)
                {
                    receiver.OnGPIO(pins[i] % 16, pins[i + 1] != 0);
                }
            }
            if(pins.Length > 0 && !telling)
            {
                telling = true;
                Tick();
            }
        }

        private void Tick()
        {
            machine.ScheduleAction(TimeInterval.FromMilliseconds(1), _ =>
            {
                if(socket == null)
                {
                    return;
                }
                Flush();
                Call(OpTime, new byte[0], out var _);
                Tick();
            });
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

        private readonly IMachine machine;
        private readonly IBusController sysbus;
        private readonly byte bus;
        private readonly long pclkHz;
        private readonly Queue<byte> tx = new Queue<byte>();
        private readonly Queue<byte> rx = new Queue<byte>();
        private readonly List<byte> postBuffer = new List<byte>();
        private Socket socket;
        private bool telling;
        private uint cr1, cr2, crcpr;
        private bool overrun, shifting, sawDrRead;
        private int generation;
        private ulong lastOut, lastEnable = ulong.MaxValue;
        private readonly uint[] moder = new uint[Ports];
        private readonly uint[] odr = new uint[Ports];
        private const int Ports = 4;
        private const ulong GpioBase = 0x48000000UL;
        private int posted;

        private const byte OpHello = 0, OpSpiXfer = 6, OpTime = 7, OpGpio = 8, OpSpiPost = 9;
        private const int StatusOk = 0, StatusNone = 0xFF;
        private const uint Cr1Mstr = 1u << 2, Cr1Spe = 1u << 6, Cr1Lsbfirst = 1u << 7;
        private const uint Cr2Errie = 1u << 5, Cr2Rxneie = 1u << 6, Cr2Txeie = 1u << 7, Cr2Frxth = 1u << 12;
        private const uint SrRxne = 1u << 0, SrTxe = 1u << 1, SrOvr = 1u << 6, SrBsy = 1u << 7;
    }
}
