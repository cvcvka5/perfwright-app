// Used by test/tft.test.mjs: fills an ST7735 display with red over the SPI hardware, D10 is CS, D8 is DC, D9 is reset.
#include "common.h"

static void send(unsigned char byte, unsigned char data) {
    if (data) PORTB |= _BV(PB0); else PORTB &= ~_BV(PB0);
    SPDR = byte; while (!(SPSR & _BV(SPIF))) {}
}
int main(void) {
    static const unsigned char window[2][5] = {{0x2A, 0, 0, 0, 127}, {0x2B, 0, 0, 0, 159}};
    serial_begin();
    PORTB = _BV(PB1);
    DDRB = _BV(PB0) | _BV(PB1) | _BV(PB2) | _BV(PB3) | _BV(PB5);
    SPCR = _BV(SPE) | _BV(MSTR); SPSR = _BV(SPI2X);
    send(0x01, 0); _delay_ms(150);
    send(0x11, 0); _delay_ms(150);
    send(0x3A, 0); send(5, 1); send(0x29, 0);
    for (unsigned char i = 0; i < 2; i++) for (unsigned char k = 0; k < 5; k++) send(window[i][k], k);
    send(0x2C, 0);
    for (unsigned n = 0; n < 128U * 160U; n++) { send(0xF8, 1); send(0x00, 1); }
    print("done");
    for (;;) {}
}
