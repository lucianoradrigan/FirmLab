// SYS-13: el robot que se para solo. Dos ruedas y un cuerpo que siempre se está cayendo: el programa
// estima la inclinación con un MPU-6050 y mueve las ruedas debajo del cuerpo, 200 veces por segundo.
// FirmLab, línea T2d. Arduino Uno R3.
//
// Conexiones: MPU-6050 SDA A4, SCL A5; encoder A en D2 y B en D3; TB6612FNG: AIN1 y BIN1 en D7, AIN2 y
//   BIN2 en D8, PWMA y PWMB en D9, STBY D6 (los dos motores hacen lo mismo). VM con la batería, por
//   un fusible y un interruptor; VCC 5 V; GND común.
// Antes de energizar: el robot en el suelo, sujeto con la mano y lejos de una escalera.
// Órdenes por el monitor: control 1 (o 0) · kp 15 · ki 100 · kd 0.45 · vuelve 1 (o 0) · estado
#include <Arduino.h>
#include <avr/wdt.h>
#include <Wire.h>

const uint8_t MPU = 0x68, PWR_MGMT_1 = 0x6B, GYRO_CONFIG = 0x1B, ACCEL_XOUT_H = 0x3B;
const uint8_t ENC_A = 2, ENC_B = 3, STBY = 6, IN1 = 7, IN2 = 8, PWM = 9;
const unsigned long PERIOD_US = 5000;      // 200 Hz
const float DT = PERIOD_US / 1e6;
const float MM = PI * 65 / (374L * 4);     // milímetros por cuenta del encoder
const float FALL = 35, UP = 5;             // grados: se cayó, y está derecho
const float LET_GO = 1.5;                  // grados que se mueve cuando ya nadie lo sujeta

volatile long count = 0;
volatile uint8_t before = 0;
const int8_t STEP[16] = {0, 1, -1, 0, -1, 0, 0, 1, 1, 0, 0, -1, 0, -1, 1, 0};
void edge() {
  const uint8_t p = PIND;
  const uint8_t now = ((p >> 2) & 1) | ((p >> 2) & 2);
  count += STEP[(before << 2) | now];
  before = now;
}

float kp = 15, ki = 100, kd = 0.45;        // PWM por grado, por grado·segundo y por grado/segundo
bool control = true, comeBack = true;
float bias = 0;                            // lo que marca el giróscopo quieto, °/s
float tilt = 0, integral = 0, speed = 0;   // grados, PWM, mm/s
long lastCount = 0, home = 0;
// En la mano espera con las ruedas sueltas: moverlas ahí no lo endereza, y se dispararían.
enum State { WAITING, BALANCING, CUT };
State state = WAITING;
float still = 0;                           // la inclinación mientras espera
unsigned long since = 0, uprightAt = 0;
uint8_t full = 0;                          // vueltas del lazo seguidas a toda velocidad
unsigned int told = 0;

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(MPU);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

// Aceleración en x y z (en g) y giro en y (en °/s), los 14 bytes en una sola lectura.
bool readImu(float &ax, float &az, float &gy) {
  Wire.beginTransmission(MPU);
  Wire.write(ACCEL_XOUT_H);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(MPU, (uint8_t)14) != 14) return false;
  int16_t v[7];
  for (uint8_t i = 0; i < 7; i++) {
    const uint8_t high = Wire.read();
    v[i] = (int16_t)(high << 8 | Wire.read());
  }
  ax = v[0] / 16384.0;
  az = v[2] / 16384.0;
  gy = v[5] / 65.5;                        // ±500 °/s
  return true;
}

void motor(float out) {
  digitalWrite(IN1, out >= 0);
  digitalWrite(IN2, out < 0);
  analogWrite(PWM, (int)fabs(out));
}
void stopMotors() {
  digitalWrite(IN1, LOW);                  // IN1 = IN2 = 0: las ruedas quedan sueltas
  digitalWrite(IN2, LOW);
  analogWrite(PWM, 0);
}

void restart() {
  integral = speed = full = 0;
  noInterrupts();
  home = lastCount = count;
  interrupts();
  since = millis();
  told = 0;
}

void wait() {
  state = WAITING;
  still = tilt;
  stopMotors();
}
void cut(const __FlashStringHelper *why) {
  state = CUT;
  uprightAt = millis();
  stopMotors();                            // en el suelo, las ruedas a toda velocidad solo hacen daño
  Serial.print(why);
  Serial.print(F(" a los "));
  Serial.print((millis() - since) / 1000.0, 1);
  Serial.println(F(" s: motores cortados"));
}

void calibrate() {
  Serial.println(F("no lo muevas: midiendo el giroscopo"));
  float sum = 0, ax = 0, az = 1, gy;
  for (int i = 0; i < 200; i++) {
    if (!readImu(ax, az, gy)) {
      Serial.println(F("el MPU-6050 no contesta en 0x68"));
      delay(1000);
      i = -1;
      sum = 0;
      continue;
    }
    sum += gy;
    delay(5);
  }
  bias = sum / 200;
  tilt = degrees(atan2(-ax, az));
  Serial.print(F("giroscopo quieto: "));
  Serial.print(bias, 2);
  Serial.println(F(" grados/s"));
}

void order(char *word, float v) {
  if (!strcmp(word, "kp")) kp = v;
  else if (!strcmp(word, "ki")) ki = v;
  else if (!strcmp(word, "kd")) kd = v;
  else if (!strcmp(word, "control")) control = v != 0;
  else if (!strcmp(word, "vuelve")) comeBack = v != 0;
  else if (strcmp(word, "estado")) {
    Serial.print(F("orden desconocida: "));
    Serial.println(word);
    return;
  }
  if (!strcmp(word, "estado")) {
    Serial.print(F("grados="));
    Serial.print(tilt, 1);
    Serial.print(F(" mm="));
    Serial.println((lastCount - home) * MM, 0);
    return;
  }
  Serial.print(F("ok "));
  Serial.print(word);
  Serial.print(' ');
  Serial.println(v, 2);
}

void orders() {
  static char buf[24];
  static uint8_t n = 0;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c != '\n' && c != '\r') {
      if (n < sizeof buf - 1) buf[n++] = c;
      continue;
    }
    buf[n] = 0;
    if (n == 0) continue;
    n = 0;
    char *space = strchr(buf, ' ');
    const float v = space ? atof(space + 1) : 0;
    if (space) *space = 0;
    order(buf, v);
  }
}

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  pinMode(STBY, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(PWM, OUTPUT);
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  stopMotors();
  Serial.println(F("SYS-13 sujeta el robot derecho"));
  Wire.begin();
  Wire.setClock(400000);
  write8(PWR_MGMT_1, 0x01);                // despierto, con el reloj del giróscopo
  write8(GYRO_CONFIG, 0x08);               // ±500 °/s
  delay(100);
  calibrate();
  attachInterrupt(digitalPinToInterrupt(ENC_A), edge, CHANGE);
  attachInterrupt(digitalPinToInterrupt(ENC_B), edge, CHANGE);
  digitalWrite(STBY, HIGH);
  wait();
  Serial.println(F("listo: suelta el robot"));
  wdt_enable(WDTO_250MS);               // si loop() se cuelga, el Uno se reinicia y los motores se detienen
}

void loop() {
  wdt_reset();
  static unsigned long next = micros();
  orders();
  if ((long)(micros() - next) < 0) return;
  next += PERIOD_US;

  float ax, az, gy;
  if (!readImu(ax, az, gy)) {              // sin sensor no hay control: motores fuera
    stopMotors();
    return;
  }
  gy -= bias;
  // Filtro complementario: el giróscopo es rápido y se corre; el acelerómetro no se corre, pero
  // confunde un empujón con una inclinación. Se le cree al primero, y el segundo lo corrige de a poco.
  // Con los motores cortados nada acelera: ahí lo corrige más rápido, y olvida el golpe de la caída.
  const float trust = state == CUT ? 0.05 : 0.002;
  tilt = (1 - trust) * (tilt + gy * DT) + trust * degrees(atan2(-ax, az));

  if (state == CUT) {
    if (fabs(tilt) > UP) uprightAt = millis();
    if (millis() - uprightAt < 1000) return;
    wait();
    Serial.println(F("derecho otra vez: sueltalo"));
  }
  if (state == WAITING) {
    still += 0.02 * (tilt - still);
    if (fabs(tilt - still) < LET_GO) return;
    state = BALANCING;                     // empezó a caerse: ya lo soltaron
    restart();
    Serial.println(control ? F("suelto: equilibrando") : F("suelto, y sin control"));
  }
  if (fabs(tilt) > FALL) return cut(F("caido"));

  noInterrupts();
  const long now = count;
  interrupts();
  speed += 0.1 * ((now - lastCount) * MM / DT - speed);
  lastCount = now;
  if (!control) return stopMotors();

  // Hacia dónde inclinarse: hacia atrás si va muy rápido o si se alejó de su marca.
  const float lean = comeBack ? constrain(0.01 * speed + 0.005 * (now - home) * MM, -6, 6) : 0;
  const float error = tilt + lean;
  integral = constrain(integral + ki * error * DT, -255, 255);
  const float out = constrain(kp * error + integral + kd * gy, -255, 255);
  motor(out);
  // Medio segundo a toda velocidad no es equilibrio: alguien lo tomó en la mano, o ya no alcanza.
  full = fabs(out) == 255 ? full + 1 : 0;
  if (full >= 100) return cut(F("a toda velocidad"));

  const unsigned int s = (millis() - since) / 1000;
  if (s >= told + 10) {
    told = s - s % 10;
    Serial.print(F("de pie "));
    Serial.print(told);
    Serial.print(F(" s, a "));
    Serial.print((now - home) * MM, 0);
    Serial.println(F(" mm"));
  }
}
