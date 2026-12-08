#!/usr/bin/env python3
"""Didactic, reproducible PCB first-order calculations. No IPC-2152 thermal rating.
Python >=3.8, standard library only.
"""
from math import pi, sqrt, log10
RHO20 = 1.72e-8
ALPHA = 0.0039

def copper_rho(Tc):
    return RHO20 * (1 + ALPHA * (Tc - 20))

def width_vdrop_mm(current_A, length_mm, thick_um, allowed_mV, temp_C=70):
    return 1e3 * copper_rho(temp_C) * (length_mm*1e-3) * current_A / ((thick_um*1e-6)*(allowed_mV*1e-3))

def i2c_bounds(Vdd=3.3, Vol=0.4, Iol_mA=3., C_pf=100., rise_ns=300.):
    return ((Vdd-Vol) / (Iol_mA*1e-3), rise_ns*1e-9/(.8473*C_pf*1e-12))

def gamma_load(zL=100., z0=50.):
    return (zL-z0)/(zL+z0)

if __name__ == "__main__":
    print("1-way copper width at 70 C: {:.3f} mm".format(width_vdrop_mm(2.5, 60, 35, 50)))
    rp_min, rp_max = i2c_bounds()
    print("I2C pull-up interval: {:.1f} to {:.1f} ohm".format(rp_min, rp_max))
    print("I2C 2.2k rise time: {:.1f} ns".format(.8473*2200*100e-12*1e9))
    print("100 ohm load on 50 ohm line: Gamma={:.4f}, return loss={:.2f} dB".format(gamma_load(), -20*log10(abs(gamma_load()))))
