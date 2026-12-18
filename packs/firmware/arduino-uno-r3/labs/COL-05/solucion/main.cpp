// Colegio · Proyecto 5 · Solución del desafío (solo para docentes): luz que no tiembla.
// Dos umbrales (histéresis): se enciende bajo 280 y se apaga recién sobre 340. Entre los dos no
// cambia, así una sombra o un parpadeo de la luz no la hace titilar. Y con el LED en el pin 9,
// cuanto más oscuro, más fuerte brilla.
#include <Arduino.h>

const int PIN_LUZ = A0, PIN_LED = 9;
const int ENCENDER_BAJO = 280, APAGAR_SOBRE = 340;
bool encendida = false;

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int luz = analogRead(PIN_LUZ);
  if (!encendida && luz < ENCENDER_BAJO) encendida = true;
  if (encendida && luz > APAGAR_SOBRE) encendida = false;
  int brillo = encendida ? map(constrain(luz, 0, ENCENDER_BAJO), 0, ENCENDER_BAJO, 255, 40) : 0;
  analogWrite(PIN_LED, brillo);
  Serial.print("luz: ");
  Serial.print(luz);
  Serial.print("  brillo: ");
  Serial.println(brillo);
  delay(300);
}
