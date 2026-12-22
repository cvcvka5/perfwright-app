// Used by test/mcu.test.mjs: button in, LED out, analog in, PWM out, SPI out, serial echo.
#include "common.h"

int main(void) {
    serial_begin();
    PORTD |= _BV(PD2);               // D2: input with pull-up, button to ground
    DDRD |= _BV(PD3);                // D3: on while the button is pressed
    DDRB |= _BV(PB1) | _BV(PB2) | _BV(PB3) | _BV(PB5); // D9 PWM, D10 latch, D11 MOSI, D13 SCK
    TCCR1A = _BV(COM1A1) | _BV(WGM11) | _BV(WGM10); TCCR1B = _BV(CS11) | _BV(CS10); // 10 bit, 244 Hz
    ADMUX = _BV(REFS0); ADCSRA = _BV(ADEN) | 7; // A0 against 5 V
    SPCR = _BV(SPE) | _BV(MSTR) | _BV(SPR0);
    SPDR = 0xA5; while (!(SPSR & _BV(SPIF))) {} PORTB |= _BV(PB2);
    print("ready\n");
    for (;;) {
        if (PIND & _BV(PD2)) PORTD &= ~_BV(PD3); else PORTD |= _BV(PD3);
        ADCSRA |= _BV(ADSC); while (ADCSRA & _BV(ADSC)) {}
        OCR1A = ADC;
        if (UCSR0A & _BV(RXC0)) { char c = UDR0; if (c == '?') { number(ADC); put('\n'); } else put(c); }
    }
}
