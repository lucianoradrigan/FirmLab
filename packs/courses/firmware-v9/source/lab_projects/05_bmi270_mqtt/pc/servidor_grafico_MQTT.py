import json
import os
import threading
import collections
import numpy as np
import paho.mqtt.client as mqtt
import matplotlib.pyplot as plt
import matplotlib.animation as animation

# --- CONFIGURACIÓN MQTT ---
BROKER = os.getenv('MQTT_HOST', '127.0.0.1')
PORT = int(os.getenv('MQTT_PORT', '1883'))
TOPIC = os.getenv('MQTT_TOPIC', 'esp32/vibracion')

# --- PARÁMETROS INICIALES (Se actualizan automáticamente con el JSON) ---
DEFAULT_FS = 200.0
DEFAULT_N = 256
DEFAULT_NUM_BINS = DEFAULT_N // 2
MAX_FRAMES = 60  # Historial horizontal en pantalla (60 ventanas)

# Búferes circulares para aceleración eficaz AC (sin gravedad)
time_indices = list(range(MAX_FRAMES))
rms_x_buffer = collections.deque([0.0] * MAX_FRAMES, maxlen=MAX_FRAMES)
rms_y_buffer = collections.deque([0.0] * MAX_FRAMES, maxlen=MAX_FRAMES)
rms_z_buffer = collections.deque([0.0] * MAX_FRAMES, maxlen=MAX_FRAMES)

# Matriz 2D para el espectrograma y variables de estado espectral
spec_buffer = np.zeros((DEFAULT_NUM_BINS, MAX_FRAMES))
current_fs = DEFAULT_FS
current_df = DEFAULT_FS / DEFAULT_N
current_n = DEFAULT_N
extent_dirty = False
packets_received = 0

lock = threading.Lock()


def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        print(f"[MQTT] Suscrito exitosamente al tópico: '{TOPIC}'")
        client.subscribe(TOPIC)
    else:
        print(f"[MQTT] Error de conexión con el broker. Código: {rc}")


def on_message(client, userdata, msg):
    global spec_buffer, current_fs, current_df, current_n, extent_dirty, packets_received
    try:
        payload = json.loads(msg.payload.decode('utf-8'))

        rx = float(payload.get("rms_x", 0.0))
        ry = float(payload.get("rms_y", 0.0))
        rz = float(payload.get("rms_z", 0.0))
        fft_vals = payload.get("fft", [])

        n_val = int(payload.get("n", len(fft_vals) * 2 if fft_vals else DEFAULT_N))
        fs_val = float(payload.get("fs", DEFAULT_FS))
        df_val = float(payload.get("df", fs_val / n_val if n_val > 0 else 0.781))

        with lock:
            rms_x_buffer.append(rx)
            rms_y_buffer.append(ry)
            rms_z_buffer.append(rz)

            num_bins = len(fft_vals)
            if num_bins > 0:
                # Reajustar matriz si cambia el tamaño de ventana N en la ESP32
                if spec_buffer.shape[0] != num_bins:
                    spec_buffer = np.zeros((num_bins, MAX_FRAMES))
                    extent_dirty = True

                # Marcar actualización de eje Y si varía fs
                if abs(fs_val - current_fs) > 0.2:
                    extent_dirty = True

                spec_buffer = np.roll(spec_buffer, -1, axis=1)
                spec_buffer[:, -1] = fft_vals

            current_fs = fs_val
            current_df = df_val
            current_n = n_val
            packets_received += 1

    except Exception as e:
        print(f"[ERROR] Fallo procesando paquete JSON: {e}")


# Inicializar cliente MQTT (compatible con Paho v1 y v2)
try:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
except AttributeError:
    client = mqtt.Client()

client.on_connect = on_connect
client.on_message = on_message
client.connect(BROKER, PORT, 60)
client.loop_start()

# --- CONFIGURACIÓN DE LA INTERFAZ GRÁFICA ---
fig, (ax_rms, ax_spec, ax_info) = plt.subplots(
    3, 1,
    figsize=(11.5, 9.2),
    gridspec_kw={'height_ratios': [1.0, 1.35, 0.58]}
)
fig.canvas.manager.set_window_title('Monitoreo de Vibraciones')

# 1. Panel superior: Aceleración RMS por Eje
line_x, = ax_rms.plot(time_indices, list(rms_x_buffer), color='tab:blue', lw=1.6, label='RMS X')
line_y, = ax_rms.plot(time_indices, list(rms_y_buffer), color='tab:orange', lw=1.6, label='RMS Y')
line_z, = ax_rms.plot(time_indices, list(rms_z_buffer), color='tab:green', lw=1.6, label='RMS Z')

ax_rms.set_title('Aceleración RMS sin gravedad por Eje', fontsize=11, fontweight='bold')
ax_rms.set_ylabel('RMS ($m/s^2$)')
ax_rms.set_xlim(0, MAX_FRAMES - 1)
ax_rms.grid(True, linestyle='--', alpha=0.6)
ax_rms.legend(loc='upper left', ncol=3)

# 2. Panel central: Espectrograma de Frecuencias
extent = [0, MAX_FRAMES - 1, 0, DEFAULT_FS / 2.0]
im = ax_spec.imshow(
    spec_buffer,
    aspect='auto',
    origin='lower',
    extent=extent,
    cmap='inferno',
    interpolation='nearest',
    vmin=0.0,
    vmax=0.5
)

cbar = fig.colorbar(im, ax=ax_spec, orientation='vertical', pad=0.02)
cbar.set_label('Amplitud ($m/s^2$)', rotation=270, labelpad=15)

ax_spec.set_title('Espectrograma de Frecuencias en Tiempo Real (Ventana Hann)', fontsize=11, fontweight='bold')
ax_spec.set_xlabel('Ventana temporal (Últimos 60 paquetes recibidos)')
ax_spec.set_ylabel('Frecuencia (Hz)')

# 3. Panel inferior: Metadatos (fs, df, n) y guía de interpretación
ax_info.axis('off')
info_box = dict(boxstyle='round,pad=0.6', facecolor='#f4f6f9', edgecolor='#b0bec5', linewidth=1.2)
info_text = ax_info.text(
    0.01, 0.92,
    "Esperando primer paquete JSON desde el broker MQTT...",
    transform=ax_info.transAxes,
    fontsize=9.5,
    verticalalignment='top',
    family='monospace',
    bbox=info_box
)


def format_telemetry_text(fs, df, n, rx, ry, rz, count):
    f_nyquist = fs / 2.0
    t_window = (n / fs) if fs > 0 else 0.0
    bins = n // 2
    return (
        f"PARÁMETROS DE ADQUISICIÓN EN VIVO (Paquetes recibidos: {count})\n"
        f"• fs = {fs:6.1f} Hz   -> Frecuencia de muestreo real del sensor (rango útil hasta Nyquist: 0 - {f_nyquist:.1f} Hz).\n"
        f"• df = {df:6.3f} Hz   -> Resolución espectral: salto de frecuencia entre cada fila del espectrograma ({bins} bandas).\n"
        f"• n  = {n:6d}      -> Muestras por ventana: cada punto horizontal equivale a {t_window:.2f} s de vibración.\n"
        f"--------------------------------------------------------------------------------------------------------------\n"
        f"LECTURA RÁPIDA: RMS actual [X={rx:.3f}, Y={ry:.3f}, Z={rz:.3f} m/s²] mide intensidad global sin gravedad (0 = reposo).\n"
        f"                En el espectrograma, zonas más brillantes indican mayor amplitud de vibración en esa frecuencia."
    )


def update(frame):
    global extent_dirty
    with lock:
        y_x = list(rms_x_buffer)
        y_y = list(rms_y_buffer)
        y_z = list(rms_z_buffer)

        line_x.set_ydata(y_x)
        line_y.set_ydata(y_y)
        line_z.set_ydata(y_z)

        # Escala vertical ajustada para vibración AC (sensible a amplitudes bajas)
        all_vals = y_x + y_y + y_z
        min_val, max_val = min(all_vals), max(all_vals)
        margin = max(0.05, (max_val - min_val) * 0.15)
        ax_rms.set_ylim(max(0.0, min_val - margin), max_val + margin)

        # Actualizar espectrograma
        im.set_data(spec_buffer)
        if extent_dirty and current_fs > 0:
            im.set_extent([0, MAX_FRAMES - 1, 0, current_fs / 2.0])
            ax_spec.set_ylim(0, current_fs / 2.0)
            extent_dirty = False

        spec_max = np.max(spec_buffer)
        if spec_max > 0.02:
            im.set_clim(vmin=0.0, vmax=spec_max * 1.1)

        # Actualizar panel inferior con fs, df y n
        info_text.set_text(
            format_telemetry_text(
                current_fs, current_df, current_n,
                y_x[-1], y_y[-1], y_z[-1],
                packets_received
            )
        )

    return line_x, line_y, line_z, im, info_text


ani = animation.FuncAnimation(fig, update, interval=100, blit=False, cache_frame_data=False)

try:
    plt.tight_layout()
    plt.show()
finally:
    client.loop_stop()
    client.disconnect()