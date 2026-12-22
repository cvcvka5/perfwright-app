// Used by test/sensors.test.mjs: reads a DS18B20 on D2 and a DHT22 on D3 with the timing of compiled code.
#include "common.h"

#define LOW2 (DDRD |= _BV(PD2))
#define FREE2 (DDRD &= ~_BV(PD2))
static unsigned char reset(void) { LOW2; _delay_us(480); FREE2; _delay_us(70); unsigned char there = !(PIND & _BV(PD2)); _delay_us(410); return there; }
static void put_bit(unsigned char v) { LOW2; if (v) _delay_us(8); else _delay_us(65); FREE2; if (v) _delay_us(55); else _delay_us(5); }
static unsigned char get_bit(void) { LOW2; _delay_us(3); FREE2; _delay_us(9); unsigned char v = !!(PIND & _BV(PD2)); _delay_us(53); return v; }
static void put_byte(unsigned char v) { for (unsigned char i = 0; i < 8; i++) put_bit(v >> i & 1); }
static unsigned char get_byte(void) { unsigned char v = 0; for (unsigned char i = 0; i < 8; i++) if (get_bit()) v |= 1 << i; return v; }
// how long D3 stays at a level, in turns of the loop; 0 when it never ends
static unsigned length(unsigned char high) { unsigned n = 0; while (!!(PIND & _BV(PD3)) == high) if (!++n) return 0; return n; }

int main(void) {
    serial_begin();
    number(reset()); put(' ');
    put_byte(0xCC); put_byte(0x44); while (!get_bit()) {}
    reset(); put_byte(0xCC); put_byte(0xBE);
    for (unsigned char i = 0; i < 9; i++) { number(get_byte()); put(' '); }
    put('\n');
    DDRD |= _BV(PD3); _delay_us(1100); DDRD &= ~_BV(PD3); PORTD |= _BV(PD3); _delay_us(55);
    length(0); length(1);
    unsigned char data[5] = {0};
    for (unsigned char i = 0; i < 40; i++) { unsigned low = length(0), high = length(1); data[i / 8] = data[i / 8] << 1 | (high > low); }
    for (unsigned char i = 0; i < 5; i++) { number(data[i]); put(' '); }
    put('\n');
    for (;;) {}
}
