/*
  Ferma de legume — senzor ESP32 pentru solar / răsadniță
  Trimite temperatura și umiditatea prin WiFi direct în baza de date Supabase.
  Laptopul nu trebuie să fie pornit.

  Ce îți trebuie:
   - placă ESP32 (ex. ESP32 DevKit) + alimentator USB 5V
   - senzor DHT22 (AM2302): VCC -> 3V3, GND -> GND, DATA -> GPIO 4
     (rezistor de 10 kΩ între DATA și 3V3 dacă senzorul nu e pe plăcuță)
   - opțional: senzor capacitiv de umiditate a solului pe GPIO 34
   - semnal WiFi în solar

  În Arduino IDE:
   1. File > Preferences > Additional boards URLs:
        https://espressif.github.io/arduino-esp32/package_esp32_index.json
      apoi Tools > Board > Boards Manager > instalează „esp32”.
   2. Tools > Manage Libraries > instalează „DHT sensor library” (Adafruit) și „Adafruit Unified Sensor”.
   3. Completează mai jos WiFi-ul și cele 3 valori din aplicație:
      - SUPABASE_URL și SUPABASE_KEY: aceleași ca în config.js al aplicației
      - TOKEN: în aplicație, Parcele și date > Senzori ESP32 > „+ Senzor ESP32”, copiază codul.
   4. Tools > Board > „ESP32 Dev Module”, alege portul și apasă Upload.
      În Serial Monitor (115200) vezi ce trimite.
*/
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>

// ---- de completat ----
const char* WIFI_NUME    = "numele-retelei";
const char* WIFI_PAROLA  = "parola-wifi";
const char* SUPABASE_URL = "https://xxxx.supabase.co";
const char* SUPABASE_KEY = "sb_publishable_...";
const char* TOKEN        = "codul-senzorului-din-aplicatie";
// ----------------------

#define PIN_DHT 4
#define FOLOSESTE_SOL false
#define PIN_SOL 34
#define SOL_USCAT 3000   // valoarea citită cu senzorul în aer (calibrează)
#define SOL_UD 1300      // valoarea citită cu senzorul în apă (calibrează)
const unsigned long INTERVAL_MS = 10UL * 60UL * 1000UL;  // o citire la 10 minute

DHT dht(PIN_DHT, DHT22);

void conecteazaWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_NUME, WIFI_PAROLA);
  Serial.print("Conectare WiFi");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " OK" : " eșuat");
}

bool trimite(float t, float h, int sol) {
  WiFiClientSecure client;
  client.setInsecure();  // simplu: nu verifică certificatul serverului
  HTTPClient http;
  String url = String(SUPABASE_URL) + "/rest/v1/rpc/adauga_citire";
  if (!http.begin(client, url)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_KEY);
  String corp = String("{\"p_token\":\"") + TOKEN + "\",\"p_t\":" + String(t, 1) + ",\"p_h\":" + String(h, 1);
  if (sol >= 0) corp += ",\"p_s\":" + String(sol);
  corp += "}";
  int cod = http.POST(corp);
  Serial.printf("Trimis %s -> HTTP %d\n", corp.c_str(), cod);
  if (cod < 200 || cod >= 300) Serial.println(http.getString());
  http.end();
  return cod >= 200 && cod < 300;
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  delay(2000);
  conecteazaWiFi();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  int sol = -1;
  if (FOLOSESTE_SOL) sol = constrain(map(analogRead(PIN_SOL), SOL_USCAT, SOL_UD, 0, 100), 0, 100);

  if (isnan(t) || isnan(h)) {
    Serial.println("Eroare citire DHT22");
    delay(5000);
    return;
  }
  conecteazaWiFi();
  if (WiFi.status() == WL_CONNECTED) {
    if (!trimite(t, h, sol)) { delay(30000); trimite(t, h, sol); }  // o a doua încercare
  }
  delay(INTERVAL_MS);
}
