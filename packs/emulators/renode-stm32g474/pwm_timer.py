# A general-purpose STM32 timer for Renode (stm32g474.repl: timer2/3/4) that only keeps its
# registers and logs each PWM channel's configuration when it changes:
#   "pwm ch<N> psc=<PSC> arr=<ARR> ccr=<CCRn> on=<CEN and CCnE>"
# bridge.py turns those lines into pin states. Offsets: RM0440 section 29 (IronPython 2: keep this file ASCII).
if request.IsInit:
    regs = {}
    last = {}
elif request.IsWrite:
    regs[request.Offset] = request.Value
    if request.Offset in (0x00, 0x20, 0x28, 0x2C, 0x34, 0x38, 0x3C, 0x40):
        for ch in range(1, 5):
            now = (regs.get(0x28, 0), regs.get(0x2C, 0xFFFF), regs.get(0x34 + 4 * (ch - 1), 0),
                   (regs.get(0x00, 0) & 1) & ((regs.get(0x20, 0) >> (4 * (ch - 1))) & 1))
            if last.get(ch) != now and (now[3] or ch in last):
                last[ch] = now
                self.NoisyLog("pwm ch%d psc=%d arr=%d ccr=%d on=%d" % ((ch,) + now))
elif request.IsRead:
    request.Value = regs.get(request.Offset, 0xFFFF if request.Offset == 0x2C else 0)
