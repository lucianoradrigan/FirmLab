// OBJ-06: alarma de puerta. Un interruptor magnético (o un botón) dice si la puerta está cerrada;
// al abrirse suena una sirena, se activa un relé y sale un aviso por la red. FirmLab, Etapa 23:
// Uno, ESP32-S3 (DevKitC-1 e IM-V2) y NUCLEO-G474RE.
//
// El aviso: el Uno y la NUCLEO no tienen radio, así que lo mandan por el puerto serie a una
// pasarela (la Pi) que lo publica por MQTT en firmlab/alarma; la vista previa del navegador hace
// de pasarela. Las ESP32 lo mandan ellas mismas por ESP-NOW, en difusión, a quien escuche en el
// canal 1 (por ejemplo la «pantalla» de IOT-09), con la MAC inventada 02:00:00:00:00:01.
//
// Conexiones:
//   Uno y NUCLEO: puerta D2 (a GND con la puerta cerrada; pull-up interno), zumbador pasivo D8,
//   relé D7. DevKitC-1: puerta 10, zumbador 7, relé 16. El módulo de relé, con su 5 V.
//   IM-V2: la puerta es el botón BOOT (GPIO0, activo en bajo); el relé de la placa está en el pin 1
//   del expansor FXL6408 (I²C: SDA 42, SCL 2; dirección 0x44 como en el ejemplo del bloque
//   fxl6408, por confirmar en la placa); el LED1 RGB es activo en bajo (rojo en GPIO4). No tiene
//   zumbador: la sirena es lo que se conecte al relé.
#include <Arduino.h>

#if defined(FIRMLAB_BOARD_IMV2)
#include <Wire.h>
const uint8_t DOOR_PIN = 0, LED_R = 4, LED_G = 5, LED_B = 6;
const uint8_t FXL_ADDR = 0x44, FXL_RELAY = 1;
#define HAS_BUZZER 0
#elif defined(ARDUINO_ARCH_ESP32)
const uint8_t DOOR_PIN = 10, BUZZER_PIN = 7, RELAY_PIN = 16;
#define HAS_BUZZER 1
#else
const uint8_t DOOR_PIN = 2, BUZZER_PIN = 8, RELAY_PIN = 7;
#define HAS_BUZZER 1
#endif

const unsigned long REARM_MS = 5000;   // la sirena sigue 5 s después de cerrar la puerta
const unsigned long SIREN_MS = 250;    // cada cuánto cambia el tono

#if defined(ARDUINO_ARCH_ESP32)
// ---- ESP-NOW (bloque firmlab-espnow, lab IOT-09): difusión en el canal 1. ----
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
static const uint8_t OWN_MAC[6] = {0x02, 0x00, 0x00, 0x00, 0x00, 0x01};
static const uint8_t BROADCAST[6] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};
void netBegin() {
  WiFi.mode(WIFI_STA);
  esp_wifi_stop();
  esp_wifi_set_mac(WIFI_IF_STA, OWN_MAC);
  esp_wifi_start();
  esp_wifi_set_channel(1, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) return;
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, BROADCAST, 6);
  peer.channel = 1;
  peer.ifidx = WIFI_IF_STA;
  esp_now_add_peer(&peer);
}
void netNotice(const char *text) {
  esp_now_send(BROADCAST, (const uint8_t *)text, strlen(text));   // nadie acusa una difusión
}
#else
void netBegin() {}
void netNotice(const char *text) {
  // Sin radio: una línea para la pasarela, «aviso: <tópico> <mensaje>».
  Serial.print(F("aviso: firmlab/alarma "));
  Serial.println(text);
}
#endif

#if defined(FIRMLAB_BOARD_IMV2)
// ---- El relé de la IM-V2, por el FXL6408: dirección (0x03), salida (0x05), alta Z (0x07). ----
void fxlWrite(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(FXL_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}
void outputsBegin() {
  Wire.begin(42, 2);
  fxlWrite(0x07, 0x00);                 // ninguna salida en alta impedancia
  fxlWrite(0x05, 0x00);                 // todas en bajo: relé suelto
  fxlWrite(0x03, 1 << FXL_RELAY);       // el pin del relé, salida
  for (uint8_t p : {LED_R, LED_G, LED_B}) {
    pinMode(p, OUTPUT);
    digitalWrite(p, HIGH);              // activo en bajo: HIGH es apagado
  }
}
void relay(bool on) { fxlWrite(0x05, on ? 1 << FXL_RELAY : 0); }
void sirenStep(bool high) { digitalWrite(LED_R, high ? LOW : HIGH); }   // rojo que parpadea
void sirenOff() { digitalWrite(LED_R, HIGH); }
#else
void outputsBegin() {
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);
}
void relay(bool on) { digitalWrite(RELAY_PIN, on ? HIGH : LOW); }
void sirenStep(bool high) { tone(BUZZER_PIN, high ? 880 : 660); }   // dos tonos, como una sirena
void sirenOff() { noTone(BUZZER_PIN); }
#endif

bool alarmOn = false, high = false;
unsigned long closedAt = 0, lastSiren = 0;
unsigned notices = 0;

bool doorOpen() { return digitalRead(DOOR_PIN) == HIGH; }   // cerrada: el imán junta el contacto a GND

void notice(const char *what) {
  char text[48];
  snprintf(text, sizeof text, "{\"puerta\":\"%s\",\"n\":%u}", what, ++notices);
  netNotice(text);
  Serial.print(F("aviso #"));
  Serial.print(notices);
  Serial.print(F(" enviado: puerta "));
  Serial.println(what);
}

void setup() {
  Serial.begin(115200);
  pinMode(DOOR_PIN, INPUT_PULLUP);
  outputsBegin();
  netBegin();
  Serial.println(doorOpen() ? F("OBJ-06 alarma: la puerta esta abierta; cierrala para armar") : F("OBJ-06 alarma: armada"));
}

void loop() {
  const unsigned long now = millis();
  const bool opened = doorOpen();
  if (opened && !alarmOn) {
    delay(30);                          // antirrebote: ¿sigue abierta?
    if (!doorOpen()) return;
    alarmOn = true;
    relay(true);
    Serial.println(F("ALARMA: puerta abierta"));
    notice("abierta");
  }
  if (!alarmOn) return;
  if (opened) closedAt = now;
  else if (now - closedAt >= REARM_MS) {
    alarmOn = false;
    relay(false);
    sirenOff();
    Serial.println(F("alarma: rearmada"));
    notice("cerrada");
    return;
  }
  if (now - lastSiren >= SIREN_MS) {
    lastSiren = now;
    high = !high;
    sirenStep(high);
  }
}
