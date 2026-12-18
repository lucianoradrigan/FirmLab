// ESPA-06: dos placas sin router con ESP-NOW, en Arduino-ESP32 (lab IOT-09; el bloque
// firmlab-espnow hace lo mismo en ESP-IDF).
//
// Datos de la guía de ESP-NOW de Espressif (ESP-IDF v5.5.5, que es la base de Arduino-ESP32
// 3.3.12): hasta 250 bytes por trama en la versión 1.0 (ESP_NOW_MAX_DATA_LEN); las dos placas en
// el mismo canal de Wi-Fi; la difusión (FF:FF:FF:FF:FF:FF) también se agrega como par; el callback
// de envío dice si la trama se recibió en la capa MAC, no si la aplicación la recibió.
//
// MAC INVENTADAS: 02:00:00:00:00:01 y 02:00:00:00:00:02 (administradas localmente). Así el
// programa nunca lleva la MAC de fábrica de una placa.
#include <Arduino.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include "board_pins.h"

#ifndef NODE_ID
#define NODE_ID 1
#endif
const uint8_t CHANNEL = 1;   // el mismo en las dos placas

static const uint8_t MAC_1[6] = {0x02, 0x00, 0x00, 0x00, 0x00, 0x01};
static const uint8_t MAC_2[6] = {0x02, 0x00, 0x00, 0x00, 0x00, 0x02};
static const uint8_t BROADCAST[6] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};
static const uint8_t *OWN = NODE_ID == 1 ? MAC_1 : MAC_2;
static const uint8_t *OTHER = NODE_ID == 1 ? MAC_2 : MAC_1;

// Los callbacks corren en la tarea del Wi-Fi: solo copian y avisan; loop() imprime.
static volatile bool sentDone = false, sentAcked = false;
static portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
static char rxText[ESP_NOW_MAX_DATA_LEN + 1];
static uint8_t rxFrom[6];
static volatile int rxLen = -1;

static void onSent(const esp_now_send_info_t *info, esp_now_send_status_t status) {
  (void)info;
  sentAcked = status == ESP_NOW_SEND_SUCCESS;
  sentDone = true;
}

static void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int len) {
  if (len <= 0 || len > ESP_NOW_MAX_DATA_LEN) return;
  portENTER_CRITICAL(&lock);
  memcpy(rxFrom, info->src_addr, 6);   // info solo vale dentro del callback
  memcpy(rxText, data, len);
  rxText[len] = '\0';
  rxLen = len;
  portEXIT_CRITICAL(&lock);
}

static bool addPeer(const uint8_t mac[6]) {
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, mac, 6);
  peer.channel = CHANNEL;   // el de esta placa: otro daría ESP_ERR_ESPNOW_CHAN al enviar
  peer.ifidx = WIFI_IF_STA;
  peer.encrypt = false;
  return esp_now_add_peer(&peer) == ESP_OK;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  WiFi.mode(WIFI_STA);   // estación, sin conectarse a ninguna red
  // La MAC se cambia con la interfaz detenida.
  esp_wifi_stop();
  esp_wifi_set_mac(WIFI_IF_STA, OWN);
  esp_wifi_start();
  esp_wifi_set_channel(CHANNEL, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) {
    Serial.println("esp_now_init falló");
    return;
  }
  esp_now_register_send_cb(onSent);
  esp_now_register_recv_cb(onReceive);
  addPeer(OTHER);
  addPeer(BROADCAST);
  Serial.printf("%s nodo %d listo en el canal %u, MAC %s\n", BOARD_NAME, NODE_ID, CHANNEL, WiFi.macAddress().c_str());
}

void loop() {
  static unsigned seq = 0;
  static unsigned long last = 0;
  if (rxLen >= 0) {
    char text[ESP_NOW_MAX_DATA_LEN + 1];
    uint8_t from[6];
    portENTER_CRITICAL(&lock);
    memcpy(text, rxText, sizeof text);
    memcpy(from, rxFrom, 6);
    rxLen = -1;
    portEXIT_CRITICAL(&lock);
    Serial.printf("recibido de %02x:%02x:%02x:%02x:%02x:%02x: %s\n", from[0], from[1], from[2], from[3], from[4], from[5], text);
  }
  if (millis() - last < 1000) return;
  last = millis();
  char text[48];
  int n = snprintf(text, sizeof text, "nodo %d #%u", NODE_ID, seq);
  const bool broadcast = seq % 5 == 4;
  sentDone = false;
  if (esp_now_send(broadcast ? BROADCAST : OTHER, (const uint8_t *)text, n) == ESP_OK) {
    const unsigned long t0 = millis();
    while (!sentDone && millis() - t0 < 100) delay(1);
    if (!sentDone) Serial.printf("#%u: sin callback\n", seq);
    else if (broadcast) Serial.printf("#%u difusión: en el aire (nadie acusa una difusión)\n", seq);
    else Serial.printf("#%u: %s\n", seq, sentAcked ? "acuse de la otra radio" : "sin acuse (¿apagada, lejos o en otro canal?)");
  }
  seq++;
}
