String join(String a, const String &b) { a += b; return a; }
String names[3] = {"one", "two"};
struct Item { String label; int n; };
Item items[2];
class Counter { private: int n; int step; public: Counter(int s = 1) : n(0), step(s) {} void tick() { n += step; } int value() const { return n; } void reset(); };
void Counter::reset() { n = 0; }
Counter one, five(5);
char buf[40];
void setup() {
  Serial.begin(115200);
  String s = "Hello"; s += ' '; s += 5; s += ","; s += 1.5; Serial.println(s); Serial.println(s.length());
  Serial.println(join("a", "b") + "c" + 7 + 'd' + 2.25); Serial.println(names[1] + names[2] + "|"); Serial.println(s == "Hello 5,1.50"); Serial.println(s.indexOf("lo")); Serial.println(s.indexOf('z')); Serial.println(s.substring(1, 3)); Serial.println(s.substring(6));
  s.toUpperCase(); Serial.println(s); s.replace("L", "l"); Serial.println(s); s = "  42abc "; s.trim(); Serial.println(s.toInt() + 1); Serial.println(String("3.75").toFloat() * 2); Serial.println(s.charAt(0)); Serial.println(s[1]); Serial.println(s.startsWith("42")); Serial.println(s.endsWith("x")); s.remove(0, 2); Serial.println(s); 
  Serial.println(String(255, HEX)); Serial.println(String(3.14159, 3)); Serial.println(String(-7)); Serial.println(String('c')); Serial.println(String("a") < String("b")); s = ""; for (int i = 0; i < 5; i++) s = s + i; Serial.println(s);
  items[1].label = "item"; items[1].n = 4; Item c = items[1]; c.label += "!"; Serial.println(c.label + c.n + items[1].label);
  one.tick(); one.tick(); five.tick(); five.tick(); Serial.println(one.value() * 100 + five.value()); five.reset(); Serial.println(five.value()); Counter *cp = &one; cp->tick(); Serial.println(cp->value()); Counter loc = Counter(3); loc.tick(); Serial.println(loc.value());
  strcpy(buf, "abc"); strcat(buf, "def"); Serial.println(buf); Serial.println(strlen(buf)); Serial.println(strcmp(buf, "abcdef") == 0); buf[3] = 0; Serial.println(buf); char *p = buf; while (*p) Serial.print(*p++, DEC); Serial.println();
  snprintf(buf, sizeof(buf), "%d|%5d|%-5d|%05d|%x|%X|%c|%s|%u|%ld|%%|%+d", 5, 42, 42, 42, 255, 255, 'q', "str", 40000U, 123456L, 7); Serial.println(buf); snprintf(buf, 6, "123456789"); Serial.println(buf); sprintf(buf, "%02d:%02d %.2s", 5, 7, "xyz"); Serial.println(buf);
  dtostrf(3.14159, 8, 3, buf); Serial.println(buf); itoa(-123, buf, 10); Serial.println(buf); itoa(255, buf, 2); Serial.println(buf); Serial.println(atoi("12x")); Serial.println(atof("2.5")); char arr[] = "xyz"; Serial.println(sizeof(arr)); Serial.println(arr[2]); s = arr; Serial.println(s); Serial.println(s.c_str()); s.toCharArray(buf, 3); Serial.println(buf);
  Serial.println(isDigit('5')  ? 1 : 0); Serial.println(isAlpha('5') ? 1 : 0); Serial.println((char)toupper('q')); Serial.println(sqrt(2), 5); Serial.println(pow(2, 10)); Serial.println(sin(1), 4); Serial.println(atan2(1, 2), 4); Serial.println(floor(-2.5)); Serial.println(fmod(7.5, 2)); Serial.println(sq(12)); Serial.println(PI, 5); Serial.println(0.1f + 0.2f, 8); Serial.println(1.0 / 0); Serial.println(sqrt(-1)); Serial.println(16777216.0f + 1); Serial.println(F("flash"));
  randomSeed(42); for (int i = 0; i < 4; i++) { Serial.print(random(100)); Serial.print(' '); } Serial.println(random(5, 10)); Serial.println(random(1000000));
  const char *list[] = {"red", "green"}; for (const char *x : list) Serial.print(x); Serial.println(); static float hist[4]; for (int i = 0; i < 4; i++) hist[i] = i * 0.5; float tot = 0; for (float h : hist) tot += h; Serial.println(tot); Serial.println(123.456, 0); Serial.println(0.999, 2); Serial.println(99.995);
}
void loop() {}
