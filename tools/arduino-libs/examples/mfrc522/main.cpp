// MFRC522: el lector RC522 por SPI, con SS en D10 y RST en D9. Lee el número de la tarjeta.
#include <Arduino.h>
#include <MFRC522.h>
#include <SPI.h>

MFRC522 reader(10, 9);

void setup() {
  Serial.begin(115200);
  SPI.begin();
  reader.PCD_Init();
  Serial.print("version ");
  Serial.println(reader.PCD_ReadRegister(MFRC522::VersionReg), HEX);
}

void loop() {
  if (reader.PICC_IsNewCardPresent() && reader.PICC_ReadCardSerial()) {
    Serial.print("tarjeta");
    for (byte i = 0; i < reader.uid.size; i++) {
      Serial.print(' ');
      Serial.print(reader.uid.uidByte[i], HEX);
    }
    Serial.println();
    reader.PICC_HaltA();
  }
  delay(100);
}
