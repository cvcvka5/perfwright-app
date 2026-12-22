// Used by test/i2c.test.mjs: writes to an OLED and an LCD, reads a clock and a light sensor, moves a servo, plays a tone.
#include "common.h"

static void wait(void) { while (!(TWCR & _BV(TWINT))) {} }
static unsigned char begin(unsigned char address) { // returns 1 when the device answers
    TWCR = _BV(TWINT) | _BV(TWSTA) | _BV(TWEN); wait();
    TWDR = address; TWCR = _BV(TWINT) | _BV(TWEN); wait();
    unsigned char s = TWSR & 0xF8; return s == 0x18 || s == 0x40;
}
static void send(unsigned char b) { TWDR = b; TWCR = _BV(TWINT) | _BV(TWEN); wait(); }
static unsigned char get(unsigned char more) { TWCR = _BV(TWINT) | _BV(TWEN) | (more ? _BV(TWEA) : 0); wait(); return TWDR; }
static void end(void) { TWCR = _BV(TWINT) | _BV(TWSTO) | _BV(TWEN); }

static void lcd_nibble(unsigned char n, unsigned char rs) { begin(0x4E); send(n << 4 | 0x0C | rs); send(n << 4 | 0x08 | rs); end(); _delay_us(50); }
static void lcd(unsigned char b, unsigned char rs) { lcd_nibble(b >> 4, rs); lcd_nibble(b & 15, rs); }
static void lcd_text(const char *s) { while (*s) lcd(*s++, 1); }

int main(void) {
    static const unsigned char setup[] = {0xAE, 0x20, 0x00, 0x8D, 0x14, 0xA1, 0xC8, 0x21, 0, 127, 0x22, 0, 7, 0xAF};
    serial_begin(); TWBR = 72;
    for (unsigned char a = 8; a < 120; a++) { if (begin(a << 1)) { number(a); put(' '); } end(); }
    put('\n');
    begin(0x78); send(0x00); for (unsigned char i = 0; i < sizeof setup; i++) send(setup[i]); end();
    begin(0x78); send(0x40); for (unsigned i = 0; i < 1024; i++) send(i < 128 ? 0xFF : i == 1023 ? 0x80 : 0); end(); // top 8 rows and the last pixel
    lcd_nibble(3, 0); lcd_nibble(3, 0); lcd_nibble(3, 0); lcd_nibble(2, 0); lcd(0x28, 0); lcd(0x0C, 0); lcd(0x01, 0); lcd(0x06, 0);
    lcd_text("Hello"); lcd(0xC0, 0); lcd_text("21\xDF" "C");
    begin(0xD0); send(0); end(); begin(0xD1); for (unsigned char i = 0; i < 7; i++) { unsigned char b = get(i < 6); number(b >> 4); number(b & 15); put(' '); } end(); put('\n');
    begin(0x46); send(0x10); end(); _delay_ms(5); begin(0x47); unsigned raw = get(1) << 8; raw |= get(0); end(); number(raw); put('\n');
    DDRD |= _BV(PD5) | _BV(PD6);
    for (;;) { PORTD |= _BV(PD5); _delay_us(1472); PORTD &= ~_BV(PD5); for (unsigned char i = 0; i < 18; i++) { PORTD |= _BV(PD6); _delay_us(500); PORTD &= ~_BV(PD6); _delay_us(500); } }
}
