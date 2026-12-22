# Firmware

Small programs for the emulated Arduino Nano, with their compiled `.hex` files. `pinwalk` is the demo in Simulate, `iotest` and `i2ctest` are for the tests.

After a change, with `gcc-avr` and `avr-libc` installed:

```sh
for f in pinwalk iotest i2ctest; do
  avr-gcc -mmcu=atmega328p -Os -Wall -o $f.elf $f.c && avr-objcopy -O ihex $f.elf $f.hex && rm $f.elf
done
```
