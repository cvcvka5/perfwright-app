// Shared by the small programs in this folder. Bare avr-libc, no Arduino core.
#pragma once
#define F_CPU 16000000UL
#include <avr/io.h>
#include <util/delay.h>

static void serial_begin(void) { UBRR0 = 103; UCSR0B = _BV(TXEN0) | _BV(RXEN0); }
static void put(char c) { while (!(UCSR0A & _BV(UDRE0))) {} UDR0 = c; }
static void print(const char *s) { while (*s) put(*s++); }
static void number(unsigned n) { if (n > 9) number(n / 10); put('0' + n % 10); }
