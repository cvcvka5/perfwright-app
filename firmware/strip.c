// Used by test/converters.test.mjs: sends three colours to a WS2812B strip on D6 with the timing of compiled code.
#include "common.h"

#define HIGH6 (PORTD |= _BV(PD6))
#define LOW6 (PORTD &= ~_BV(PD6))
static void send(unsigned char byte) {
    for (unsigned char i = 0; i < 8; i++, byte <<= 1) {
        if (byte & 0x80) { HIGH6; _delay_us(0.7); LOW6; _delay_us(0.3); }
        else { HIGH6; _delay_us(0.25); LOW6; _delay_us(0.6); }
    }
}
int main(void) {
    static const unsigned char data[9] = {0, 255, 0, 128, 0, 0, 1, 2, 3}; // green, red, blue for each LED
    serial_begin(); print("ok");
    DDRD |= _BV(PD6);
    _delay_us(300);
    for (unsigned char i = 0; i < 9; i++) send(data[i]);
    for (;;) {}
}
