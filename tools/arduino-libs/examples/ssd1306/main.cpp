// Adafruit SSD1306 y GFX: un rectángulo lleno y una letra en la pantalla OLED (0x3C).
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Arduino.h>
#include <Wire.h>

Adafruit_SSD1306 screen(128, 64, &Wire, -1);

void setup() {
  Serial.begin(115200);
  if (!screen.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("error: sin memoria");
    return;
  }
  screen.clearDisplay();
  screen.fillRect(8, 16, 32, 8, SSD1306_WHITE);
  screen.display();
  Serial.println("dibujado");
}

void loop() {}
