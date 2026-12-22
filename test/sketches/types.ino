#define N 5
#define SQ(x) ((x)*(x))
#define MSG "text"
const int table[N] = {1, 2, 3, 4, 5};
const byte flash[] PROGMEM = {9, 8, 7};
volatile unsigned long big = 4000000000UL;
enum State { IDLE, RUN = 5, STOP };
enum class Mode : uint8_t { A, B };
struct Point { int x; float y; char name[6]; };
struct Rect { Point a, b; byte tag = 7; };
Point ps[2] = {{1, 2.5, "ab"}, {3, 4.25, "cd"}};
State state = RUN;
int grid[3][4] = {{1,2,3,4},{5,6,7,8},{9,10,11,12}};
int sum(const int *p, int n) { int s = 0; for (int i = 0; i < n; i++) s += p[i]; return s; }
void swap(int &a, int &b) { int t = a; a = b; b = t; }
int def(int a, int b = 10) { return a * b; }
int over(int a) { return 1; }
int over(float a) { return 2; }
int over(const char *a) { return 3; }
Point make(int x) { Point p; p.x = x; p.y = x / 2.0; strcpy(p.name, "new"); return p; }
void p(const char *n, long v) { Serial.print(n); Serial.print('='); Serial.println(v); }
int twice(int v) { return 2 * v; }
int apply(int (*f)(int), int v) { return f(v); }
void setup() {
  Serial.begin(115200);
  int a = 30000; a += 10000; p("wrap", a);
  unsigned int u = 0; u--; p("u", u);
  byte b = 250; b += 10; p("b", b);
  char c = 'A' + 2; Serial.println(c); p("c", c);
  p("mix", -1 < 1U); p("shift", 1L << 20); p("shr", -16 >> 2); p("ushr", (unsigned int)-16 >> 2);
  p("div", -7 / 2); p("mod", -7 % 3); p("mul", (long)1000 * 1000);
  long l = 100000; l *= 3; p("l", l); int x = l; p("trunc", x);
  p("sq", SQ(3 + 1)); p("sum", sum(table, N)); p("size", sizeof(table) / sizeof(table[0])); p("sizep", sizeof(Point)); p("sizer", sizeof(Rect));
  p("flash", pgm_read_byte(&flash[1]));
  Serial.println(big); Serial.println(big, HEX); Serial.println(-5, BIN); Serial.println(65, OCT);
  p("enum", state == RUN); p("stop", STOP); Mode m = Mode::B; p("mode", m == Mode::B);
  for (auto &q : ps) { q.x++; Serial.print(q.name); Serial.println(q.y); }
  p("x", ps[0].x + ps[1].x); Point *pp = &ps[1]; pp->x = 77; p("pp", ps[1].x); pp--; p("pp2", pp->x);
  int i = 1, j = 2; swap(i, j); p("i", i); p("def", def(3)); p("def2", def(3, 4));
  p("o1", over(1)); p("o2", over(1.5f)); p("o3", over("s"));
  Point n = make(9); Serial.print(n.x); Serial.print(n.y); Serial.println(n.name); n = ps[1]; Serial.println(n.name);
  p("grid", grid[1][2]); int s = 0; for (int r = 0; r < 3; r++) for (int k = 0; k < 4; k++) { if (k == 2) continue; if (r == 2) break; s += grid[r][k]; } p("s", s);
  p("apply", apply(twice, 21)); p("tern", i > 1 ? 5 : 6);
  int w = 0; do { w++; if (w > 5) break; } while (true); p("w", w); while (w--) ; p("w", w);
  switch (w) { case -1: Serial.println("minus"); case 3: Serial.println("fall"); break; default: Serial.println("no"); }
  Rect r; p("tag", r.tag); bool f = 5; p("bool", f); p("not", !f); p("bits", (0x0F & ~0x05) | 0x30 ^ 0x01); p("prec", 2 + 3 * 4 - 6 / 4);
  uint32_t t = 0; t -= 5; p("t", t > 1000); Serial.println(t); uint8_t v = 200; int8_t sv = v; p("sv", sv); p("vv", v * 200); Serial.println(v * 200u);
  float fl = 10 / 4; Serial.println(fl); fl = 10 / 4.0; Serial.println(fl, 3); Serial.println(1.0 / 3, 6); Serial.println(-0.005); Serial.println(1e10); Serial.println((int)-2.7);
  a = b = 5; p("ab", a + b); a = (1, 2); p("comma", a); a = 5; a = a++ + ++a; int q = 3; p("post", q++ * 2); p("q", q); p("and", (q > 3) && (q < 5)); a |= 0x100; p("or", a & 0x100); a <<= 3; a ^= 7; a %= 1000; p("a", a);
  bitSet(b, 7); p("bs", b); bitClear(b, 0); p("bc", b); bitWrite(b, 1, 1); p("bw", b); p("br", bitRead(b, 7)); p("hb", highByte(0x1234)); p("lb", lowByte(0x1234)); p("wd", word(1, 2));
  p("map", map(512, 0, 1023, 0, 255)); p("map2", map(-5, -10, 10, 100, 0)); p("con", constrain(300, 0, 255)); p("abs", abs(-5)); p("min", min(3, 4)); p("max", max(3L, 4)); p("round", round(-2.5));
  Serial.println(B1010); Serial.println(0b11, BIN); Serial.println(true); Serial.println('x'); Serial.println((char)66); Serial.println(byte(66)); Serial.println(12L); Serial.println(MSG " joined"); Serial.write(67); Serial.write("D\n"); 
}
void loop() { }
