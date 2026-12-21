/*
  Ferma de legume — senzor pentru răsadniță
  Trimite temperatura și umiditatea către aplicație prin cablul USB.

  Ce îți trebuie:
   - Arduino Uno / Nano (sau ESP32)
   - senzor DHT22 (AM2302): VCC -> 5V, GND -> GND, DATA -> pinul 2
     (rezistor de 10 kΩ între DATA și VCC dacă senzorul nu e pe plăcuță)
   - opțional: senzor capacitiv de umiditate a solului pe A0

  În Arduino IDE: Tools > Manage Libraries > instalează „DHT sensor library” (Adafruit)
  și „Adafruit Unified Sensor”. Încarcă programul, închide Serial Monitor,
  apoi în aplicație: Răsaduri > „Conectează Arduino (USB)”.

  Fiecare linie trimisă arată așa:  {"t":22.4,"h":61.0,"s":43}
*/
#include <DHT.h>

#define PIN_DHT 2
#define TIP_DHT DHT22
#define FOLOSESTE_SOL false   // pune true dacă ai senzor de sol pe A0
#define PIN_SOL A0
#define SOL_USCAT 620         // valoarea citită cu senzorul în aer (calibrează)
#define SOL_UD 280            // valoarea citită cu senzorul în apă (calibrează)
#define INTERVAL_MS 60000UL   // o citire pe minut

DHT dht(PIN_DHT, TIP_DHT);

void setup() {
  Serial.begin(9600);
  dht.begin();
  delay(2000);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    Serial.println("# eroare citire DHT22");
  } else {
    Serial.print("{\"t\":"); Serial.print(t, 1);
    Serial.print(",\"h\":"); Serial.print(h, 1);
    if (FOLOSESTE_SOL) {
      int raw = analogRead(PIN_SOL);
      int sol = constrain(map(raw, SOL_USCAT, SOL_UD, 0, 100), 0, 100);
      Serial.print(",\"s\":"); Serial.print(sol);
    }
    Serial.println("}");
  }
  delay(INTERVAL_MS);
}
