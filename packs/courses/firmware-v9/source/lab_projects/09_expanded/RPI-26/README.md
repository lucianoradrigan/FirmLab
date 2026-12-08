# Signal spectrum and gateway feature extraction

Calculate a one-sided FFT frequency estimate and RMS from a deterministic test signal before using measured vibration data.

Hardware:
- Software: Python with numpy; no hardware for synthetic unit test
- Physical extension: BMI270 acquisition with a known sample rate and timestamp integrity
- Input units: Acceleration in g or m/s^2; retain unit metadata

Steps:
1. Install NumPy in a virtual environment or use system python3-numpy.
2. Run the deterministic reference with a 125 Hz sinusoid at 1 kHz.
3. Replace the reference vector with a measured, contiguous window only after checking sample rate and gaps.
4. Compare peak frequency and RMS to a calibrated reference.

sudo apt install python3-numpy
python3 main.py

The reference produces RMS sqrt(2), peak 125 Hz and amplitude close to 2. The bin spacing is 0.9765625 Hz. For real data, record the actual sensor ODR, window length, missed samples and calibration.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.
