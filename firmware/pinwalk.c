// The demo in Simulate: switches D2 to D13 and A0 to A5 on, one at a time, and says which.
#include "common.h"

int main(void) {
    serial_begin();
    for (;;) for (unsigned char pin = 2; pin < 20; pin++) {
        volatile unsigned char *port = pin < 8 ? &PORTD : pin < 14 ? &PORTB : &PORTC;
        unsigned char bit = _BV(pin < 8 ? pin : pin < 14 ? pin - 8 : pin - 14);
        *(port - 1) |= bit; // DDR sits just below PORT
        *port |= bit;
        put(pin < 14 ? 'D' : 'A'); number(pin < 14 ? pin : pin - 14); print(" on\r\n");
        _delay_ms(300);
        *port &= ~bit;
        *(port - 1) &= ~bit;
    }
}
