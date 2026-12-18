// ESPA-05: Wi-Fi y MQTT en Arduino-ESP32, contra el Mosquitto local del curso (make mqtt-up, o
// packs/blocks/mosquitto-broker en la red del laboratorio). Publica cada 5 s el tiempo desde el
// arranque y la intensidad de la señal en firmlab/<placa>/estado.
//
// MQTT 3.1.1 escrito a mano, sin librerías: CONNECT, PUBLISH con QoS 0 y PINGREQ son unos pocos
// bytes sobre un WiFiClient (TCP). Así se ve qué viaja por el cable; el bloque firmlab-mqtt de
// ESP-IDF (IOT-02) hace lo mismo con QoS 1, retain y reconexión.
//
// CREDENCIALES: los tres valores de abajo son marcadores. Cámbialos en tu copia y no los subas
// a ningún repositorio.
#include <Arduino.h>
#include <WiFi.h>
#include "board_pins.h"

#define WIFI_SSID  "TU_RED"
#define WIFI_PASS  "TU_CLAVE"
#define MQTT_HOST  "IP_DEL_BROKER"
const uint16_t MQTT_PORT = 1883;
const uint16_t KEEPALIVE_S = 30;

static WiFiClient tcp;
static String topic;
static unsigned long lastPublish = 0, lastPing = 0;

// Un campo de texto de MQTT: largo en 2 bytes (big-endian) y los bytes.
static void putString(uint8_t *buf, size_t &n, const char *s) {
  const size_t len = strlen(s);
  buf[n++] = (uint8_t)(len >> 8);
  buf[n++] = (uint8_t)len;
  memcpy(buf + n, s, len);
  n += len;
}

// El largo restante usa 7 bits por byte; el bit alto dice "sigue otro byte".
static size_t putLength(uint8_t *buf, size_t len) {
  size_t n = 0;
  do {
    uint8_t b = len % 128;
    len /= 128;
    if (len) b |= 0x80;
    buf[n++] = b;
  } while (len);
  return n;
}

static bool sendPacket(uint8_t type, const uint8_t *body, size_t len) {
  uint8_t head[5] = {type};
  const size_t h = 1 + putLength(head + 1, len);
  return tcp.write(head, h) == h && tcp.write(body, len) == len;
}

static bool mqttConnect() {
  if (!tcp.connect(MQTT_HOST, MQTT_PORT)) return false;
  uint8_t body[96];
  size_t n = 0;
  putString(body, n, "MQTT");
  body[n++] = 4;        // versión 3.1.1
  body[n++] = 0x02;     // clean session, sin usuario ni clave
  body[n++] = KEEPALIVE_S >> 8;
  body[n++] = KEEPALIVE_S & 0xff;
  const String id = String("firmlab-espa05-") + String((uint32_t)ESP.getEfuseMac(), HEX);
  putString(body, n, id.c_str());
  if (!sendPacket(0x10, body, n)) return false;
  // CONNACK: 0x20 0x02 <flags> <código>; 0 = aceptado.
  const unsigned long t0 = millis();
  while (tcp.available() < 4 && millis() - t0 < 3000) delay(10);
  uint8_t ack[4] = {0};
  return tcp.read(ack, 4) == 4 && ack[0] == 0x20 && ack[3] == 0;
}

static bool mqttPublish(const char *t, const char *payload) {
  uint8_t body[160];
  size_t n = 0;
  putString(body, n, t);
  const size_t len = strlen(payload);
  if (n + len > sizeof body) return false;
  memcpy(body + n, payload, len);
  return sendPacket(0x30, body, n + len);  // PUBLISH, QoS 0: sin acuse
}

void setup() {
  Serial.begin(115200);
  topic = String("firmlab/") + BOARD_NAME + "/estado";
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.printf("ESPA-05 en %s: conectando a la red...\n", BOARD_NAME);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    delay(500);
    return;
  }
  if (!tcp.connected()) {
    Serial.println(mqttConnect() ? "MQTT conectado" : "MQTT: el broker no acepta (¿IP, puerto 1883?)");
    if (!tcp.connected()) {
      delay(2000);
      return;
    }
  }
  const unsigned long now = millis();
  if (now - lastPublish >= 5000) {
    lastPublish = now;
    char payload[64];
    snprintf(payload, sizeof payload, "{\"uptime_s\":%lu,\"rssi\":%d}", now / 1000, WiFi.RSSI());
    Serial.printf("%s %s -> %s\n", mqttPublish(topic.c_str(), payload) ? "publicado" : "fallo", topic.c_str(), payload);
  }
  if (now - lastPing >= KEEPALIVE_S * 500UL) {  // PINGREQ a la mitad del keepalive
    lastPing = now;
    sendPacket(0xC0, nullptr, 0);
  }
  while (tcp.available()) tcp.read();  // PINGRESP y lo que llegue: no se usa
}
