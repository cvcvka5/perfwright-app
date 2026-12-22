unsigned long last = 0; int n = 0; byte lvl = 0;
void setup() { Serial.begin(115200); }
void loop() { if (millis() - last >= 100) { last += 100; n++; Serial.print(n); Serial.print(':'); Serial.println((millis() + 3) / 10); } if (n == 5) { delay(250); Serial.println(millis() / 10 * 10 > 700); n = 6; last = millis(); } if (n > 8) while (1); }
