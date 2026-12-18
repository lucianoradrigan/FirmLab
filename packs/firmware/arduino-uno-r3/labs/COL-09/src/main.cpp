// Colegio · Proyecto 9: Alarma con clave
// La alarma empieza ACTIVADA. Para desactivarla escribe la clave en el teclado y aprieta #.
// Si te equivocas suena un tono grave. Con * borras lo que escribiste. Con A la vuelves a activar.
//
// Conexiones:
//   teclado 4×4 (8 cables, de izquierda a derecha): filas → pines 2, 3, 4, 5
//                                                    columnas → pines A0, A1, A2, A3
//   pin 8 → pata + del zumbador pasivo;  la otra pata → GND

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta
#include <Keypad.h>   // la librería que lee el teclado

const int PIN_ZUMBADOR = 8;
const String CLAVE = "1234";   // la clave secreta (cámbiala por la tuya)

// Cómo está dibujado el teclado: 4 filas y 4 columnas.
const byte FILAS = 4;
const byte COLUMNAS = 4;
char teclas[FILAS][COLUMNAS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'},
};
byte pinesFilas[FILAS] = {2, 3, 4, 5};
byte pinesColumnas[COLUMNAS] = {A0, A1, A2, A3};
Keypad teclado = Keypad(makeKeymap(teclas), pinesFilas, pinesColumnas, FILAS, COLUMNAS);

String escrito = "";        // lo que se lleva escrito
bool activada = true;       // ¿la alarma está activada?

// Un pitido corto cada vez que aprietas una tecla.
void pitido() {
  tone(PIN_ZUMBADOR, 1000, 60);
}

void revisarClave() {
  if (escrito == CLAVE) {
    activada = false;
    Serial.println("clave correcta: alarma DESACTIVADA");
    tone(PIN_ZUMBADOR, 1500, 150);
    delay(200);
    tone(PIN_ZUMBADOR, 2000, 150);
  } else {
    Serial.println("clave incorrecta");
    tone(PIN_ZUMBADOR, 200, 600);   // un tono grave y largo
  }
  escrito = "";
}

void setup() {
  pinMode(PIN_ZUMBADOR, OUTPUT);
  Serial.begin(9600);
  Serial.println("alarma: ACTIVADA. Escribe la clave y aprieta #");
}

void loop() {
  char tecla = teclado.getKey();   // la tecla recién apretada, o NO_KEY si no hay ninguna
  if (tecla == NO_KEY) return;     // nada nuevo: loop() vuelve a empezar

  pitido();
  if (tecla == '#') {
    revisarClave();
  } else if (tecla == '*') {
    escrito = "";
    Serial.println("borrado");
  } else if (tecla == 'A') {
    activada = true;
    escrito = "";
    Serial.println("alarma: ACTIVADA");
  } else {
    escrito = escrito + tecla;     // agrega la tecla al final
    Serial.print("clave: ");
    for (unsigned int i = 0; i < escrito.length(); i++) Serial.print("*");   // no mostramos la clave
    Serial.println();
  }
}
