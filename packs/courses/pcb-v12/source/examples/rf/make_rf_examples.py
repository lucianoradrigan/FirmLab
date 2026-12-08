#!/usr/bin/env python3
"""Analytical educational RF data, NOT VNA measurements or a full-wave PCB solver.
Dependencies: numpy, matplotlib. Produces microstrip sweep and 2-port .s2p files.
"""
from pathlib import Path
from math import pi
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / 'assets' / 'engineering'
ASSETS.mkdir(parents=True, exist_ok=True)

def microstrip(w_m, h_m=.18e-3, er=4.0):
    """Quasi-static, zero-conductor-thickness approximate microstrip model.
    NOT a controlled-impedance signoff or substitute for a stackup solver.
    """
    u = w_m / h_m
    ee = (er+1)/2 + (er-1)/2 * (1+12/u)**-.5
    ee = np.where(u < 1, ee + .04*(1-u)**2, ee)
    z = np.where(u <= 1, 60/np.sqrt(ee)*np.log(8/u+u/4),
                 120*np.pi/(np.sqrt(ee)*(u+1.393+.667*np.log(u+1.444))))
    return z, ee

width_mm = np.linspace(.08,.85,400)
z, eps = microstrip(width_mm*1e-3)
idx = np.argmin(np.abs(z-50))
fig,ax = plt.subplots(figsize=(7.8,3.55))
ax.plot(width_mm,z,color='#153F62',linewidth=2.3,label='Quasi-static analytical estimate')
ax.axhline(50,color='#C8463A',linestyle='--',label='50 ohm target')
ax.axvline(width_mm[idx],color='#22A59A',linestyle=':')
ax.scatter([width_mm[idx]],[z[idx]],color='#22A59A',zorder=3)
ax.annotate(f'W ~ {width_mm[idx]:.2f} mm (illustrative)',(width_mm[idx],z[idx]),xytext=(.43,83),arrowprops={'arrowstyle':'->','color':'#22A59A'},fontsize=9)
ax.set(xlabel='Trace width W (mm)',ylabel='Estimated Z0 (ohm)',ylim=(30,130),title='Microstrip sensitivity: er=4, dielectric h=0.18 mm')
ax.grid(alpha=.3);ax.legend(fontsize=8,loc='upper right')
fig.text(.5,.01,'Zero-thickness copper assumption; no solder mask, roughness or fab tolerance. Re-solve actual stackup.',ha='center',fontsize=8)
fig.tight_layout(rect=[0,.05,1,1]);fig.savefig(ASSETS/'microstrip_width_sweep.png',dpi=220);plt.close(fig)

f=np.linspace(10e6,3e9,301)
zref=50.0
L=.1
ereff=3.1
vp=299792458/np.sqrt(ereff)
alpha=.025*np.sqrt(f/1e9) # Np/m, deliberately modest illustrative line attenuation
G=alpha+1j*2*np.pi*f/vp

def abcd_to_s(A,B,C,D,z0=50):
    denom=A+B/z0+C*z0+D
    return (A+B/z0-C*z0-D)/denom,2/denom
A=np.cosh(G*L); B=zref*np.sinh(G*L); C=np.sinh(G*L)/zref;D=A
s11_line,s21_line=abcd_to_s(A,B,C,D)
# Cascade an illustrative 4 nH series inductive launch with the same line
Z=1j*2*np.pi*f*4e-9
A_bad=A+Z*C;B_bad=B+Z*D;C_bad=C;D_bad=D
s11_bad,s21_bad=abcd_to_s(A_bad,B_bad,C_bad,D_bad)

def write_touchstone(filepath,s11,s21):
    # reciprocal symmetrical theoretical 2-port; s22 differs for launch+line
    with open(filepath,'w') as fh:
        fh.write('! Analytical teaching data, NOT measurements; cascade line and series-L launch\n')
        fh.write('# Hz S RI R 50\n')
        for i,fr in enumerate(f):
            # S22 for second model using ABCD relation
            if 'launch' in filepath.name:
                s22=(-A_bad[i]+B_bad[i]/50-C_bad[i]*50+D_bad[i])/(A_bad[i]+B_bad[i]/50+C_bad[i]*50+D_bad[i])
            else: s22=0j
            vals=[s11[i],s21[i],s21[i],s22]
            fh.write(f'{fr:.0f} '+' '.join(f'{v.real:.8e} {v.imag:.8e}' for v in vals)+'\n')
write_touchstone(HERE/'matched_line_analytical.s2p',s11_line,s21_line)
write_touchstone(HERE/'line_with_4nH_launch_analytical.s2p',s11_bad,s21_bad)
fig,ax=plt.subplots(2,1,figsize=(7.8,5.4),sharex=True)
for s11,s21,label,colour in [(s11_line,s21_line,'Ideal matched launch','#22A59A'),(s11_bad,s21_bad,'4 nH series launch','#C8463A')]:
    ax[0].plot(f*1e-9,20*np.log10(np.maximum(np.abs(s11),1e-6)),label=label,color=colour,linewidth=2)
    ax[1].plot(f*1e-9,20*np.log10(np.maximum(np.abs(s21),1e-8)),label=label,color=colour,linewidth=2)
ax[0].set(ylabel='S11 (dB)',ylim=(-70,0),title='Analytical interconnect comparison, not VNA data')
ax[1].set(xlabel='Frequency (GHz)',ylabel='S21 (dB)')
for a in ax: a.grid(alpha=.3);a.legend(fontsize=8)
fig.tight_layout();fig.savefig(ASSETS/'rf_analytical_sparameters.png',dpi=220);plt.close(fig)
print('w50',width_mm[idx], 'eps_eff',eps[idx], 'delay_ns', L/vp*1e9)
