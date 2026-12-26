// RTClib: pone en hora un DS3231 y lo lee cada segundo.
#include <Arduino.h>
#include <RTClib.h>

RTC_DS3231 rtc;

void setup() {
  Serial.begin(115200);
  if (!rtc.begin()) Serial.println("error: el DS3231 no contesta");
  rtc.adjust(DateTime(2027, 2, 28, 23, 59, 58));
}

void loop() {
  const DateTime now = rtc.now();
  char text[] = "YYYY-MM-DD hh:mm:ss";
  Serial.println(now.toString(text));
  delay(1000);
}
