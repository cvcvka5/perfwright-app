// Short help for the functions and classes that beginners' programs use most, for the code editor.
// Everything else gets its arguments from the simulator itself, see complete.mjs.

// One line each: name(arguments) | what it does. A name is module.function, Class.method, or the bare name of something built in.
const read = text =>
  new Map(
    text
      .trim()
      .split('\n')
      .map(line => {
        const [, name, sign, help] = /^\s*([\w.]+)(\([^|]*\))? \| (.*)$/.exec(line);
        return [name, { sign: sign ?? null, help }];
      }),
  );

export const PYTHON_HELP = read(`
  print(*values, sep=' ', end='\\n') | Writes values to the serial output.
  input(prompt='') | Waits for a line of text.
  len(x) | How many elements it has.
  range(start, stop, step=1) | Whole numbers from start up to, but not including, stop.
  int(x, base=10) | A whole number, from text or by cutting off the fraction.
  float(x) | A number with a fraction.
  str(x) | The value as text.
  round(x, digits) | Rounds to so many digits after the point.
  abs(x) | The number without its sign.
  min(a, b, ...) | The smallest one.
  max(a, b, ...) | The largest one.
  sum(list) | All of them added up.
  sorted(list, key=None, reverse=False) | A new, sorted list.
  enumerate(list, start=0) | Pairs of a number and an element.
  zip(a, b, ...) | Goes through several lists side by side.
  open(name, mode='r') | Opens a file. 'w' writes it anew, 'a' adds to it.
  machine.Pin(id, mode, pull, value=None) | A pin of the board, such as Pin(15, Pin.OUT) or Pin('LED', Pin.OUT).
  Pin.value(v) | Reads the pin as 0 or 1, or sets it when v is given.
  Pin.on() | Sets the pin high.
  Pin.off() | Sets the pin low.
  Pin.high() | Sets the pin high.
  Pin.low() | Sets the pin low.
  Pin.toggle() | Changes the pin to the other level.
  Pin.init(mode, pull, value=None) | Sets the pin up again.
  Pin.irq(handler, trigger) | Calls handler(pin) when the level changes.
  Pin.IN | The pin is an input.
  Pin.OUT | The pin is an output.
  Pin.OPEN_DRAIN | The pin only pulls low.
  Pin.PULL_UP | A weak resistor to 3.3 V, so an open button reads 1.
  Pin.PULL_DOWN | A weak resistor to ground, so an open button reads 0.
  Pin.IRQ_RISING | When the pin goes high.
  Pin.IRQ_FALLING | When the pin goes low.
  machine.PWM(pin, freq, duty_u16) | Switches a pin on and off by itself, to dim, to move a servo or to make a tone.
  PWM.freq(hz) | How often a second it switches.
  PWM.duty_u16(v) | The share of time it is on, 0 to 65535.
  PWM.duty_ns(ns) | How long each pulse lasts, in nanoseconds. A servo needs 1000000 to 2000000.
  PWM.deinit() | Stops it.
  machine.ADC(pin) | Measures a voltage on GP26, GP27 or GP28.
  ADC.read_u16() | The voltage as a number from 0 to 65535, which is 3.3 V.
  machine.I2C(id, scl, sda, freq=400000) | A bus with two wires for sensors and displays.
  machine.SoftI2C(scl, sda, freq=400000) | The same bus on any two pins.
  I2C.scan() | The addresses of everything that answers.
  I2C.writeto(addr, bytes) | Sends bytes to a device.
  I2C.readfrom(addr, count) | Reads bytes from a device.
  I2C.writeto_mem(addr, register, bytes) | Writes to a register of a device.
  I2C.readfrom_mem(addr, register, count) | Reads from a register of a device.
  machine.SPI(id, baudrate, sck, mosi, miso) | A fast bus for displays and converters.
  machine.Timer(period, mode, callback) | Calls callback(timer) after so many milliseconds, once or again and again.
  Timer.init(period, mode, callback) | Starts the timer.
  Timer.deinit() | Stops the timer.
  Timer.PERIODIC | Again and again.
  Timer.ONE_SHOT | Only once.
  machine.time_pulse_us(pin, level, timeout_us=1000000) | How long a pulse on the pin lasts, in microseconds.
  machine.reset() | Starts the program again, as after power comes.
  time.sleep(seconds) | Waits. Fractions such as 0.5 work too.
  time.sleep_ms(ms) | Waits so many milliseconds.
  time.sleep_us(us) | Waits so many microseconds.
  time.ticks_ms() | A clock in milliseconds. Compare two readings with ticks_diff.
  time.ticks_us() | A clock in microseconds. Compare two readings with ticks_diff.
  time.ticks_diff(later, earlier) | The time between two readings.
  time.time() | Seconds since 1 January 1970.
  time.localtime(seconds) | Year, month, day, hour, minute, second, weekday, day of the year.
  time.monotonic() | Seconds that never jump, to measure how long something takes.
  time.strftime(pattern, time) | The time as text, such as '%H:%M:%S'.
  random.randint(a, b) | A whole number from a to b, both included.
  random.choice(list) | One element by chance.
  random.random() | A number from 0 up to 1.
  neopixel.NeoPixel(pin, n) | A strip of n lights. strip[0] = (255, 0, 0) sets the first, write() shows it.
  dht.DHT11(pin) | A DHT11. Call measure(), then temperature() and humidity().
  dht.DHT22(pin) | A DHT22. Call measure(), then temperature() and humidity().
  signal.pause() | Keeps the program running, so that buttons and lights go on.
  gpiozero.LED(pin, active_high=True, initial_value=False) | A light on a GPIO.
  gpiozero.PWMLED(pin, active_high=True, initial_value=0) | A light that can be dimmed.
  gpiozero.Button(pin, pull_up=True, bounce_time=None, hold_time=1) | A button between a GPIO and ground.
  gpiozero.Servo(pin, initial_value=0) | A servo, from -1 to 1.
  gpiozero.DistanceSensor(echo, trigger, max_distance=1) | An HC-SR04. distance is in metres.
  gpiozero.MotionSensor(pin) | A motion sensor. when_motion is called when something moves.
  gpiozero.MCP3008(channel=0) | One channel of a converter. value goes from 0 to 1.
  Button.when_pressed | The function that is called when the button is pressed. Write its name without ().
  Button.when_released | The function that is called when the button is let go.
  Button.is_pressed | Whether the button is down now.
  Button.wait_for_press(timeout=None) | Waits until the button is pressed.
  picozero.LED(pin, pwm=True, active_high=True) | A light. on(), off(), blink(), pulse(), brightness.
  picozero.Button(pin, pull_up=True, bounce_time=0.02) | A button between a pin and ground.
  picozero.Speaker(pin) | A passive buzzer that plays tones and tunes.
  picozero.DistanceSensor(echo, trigger, max_distance=1) | An HC-SR04. distance is in metres.
`);
export const ARDUINO_HELP = read(`
  pinMode(pin, mode) | Makes the pin an OUTPUT, an INPUT or an INPUT_PULLUP.
  digitalWrite(pin, value) | Sets the pin HIGH or LOW.
  digitalRead(pin) | Reads the pin, HIGH or LOW.
  analogRead(pin) | Measures A0 to A7, as a number from 0 to 1023, which is 5 V.
  analogWrite(pin, value) | Dims with PWM, 0 to 255. Works on 3, 5, 6, 9, 10 and 11.
  delay(ms) | Waits so many milliseconds.
  delayMicroseconds(us) | Waits so many microseconds.
  millis() | Milliseconds since the program started.
  micros() | Microseconds since the program started.
  pulseIn(pin, value, timeout) | How long a pulse on the pin lasts, in microseconds.
  tone(pin, frequency, duration) | Plays a tone on a buzzer.
  noTone(pin) | Ends the tone.
  attachInterrupt(interrupt, function, mode) | Calls a function when a pin changes. Use digitalPinToInterrupt(2) or (3).
  digitalPinToInterrupt(pin) | The number of the interrupt of pin 2 or 3.
  map(value, fromLow, fromHigh, toLow, toHigh) | Moves a number from one range to another.
  constrain(value, low, high) | Keeps a number between two limits.
  random(min, max) | A number from min up to, but not including, max.
  shiftOut(dataPin, clockPin, order, value) | Sends a byte to a shift register.
  Serial.begin(baud) | Starts the serial output, usually with 9600.
  Serial.print(value) | Writes a value.
  Serial.println(value) | Writes a value and ends the line.
  Serial.available() | How many characters were sent to the board and wait to be read.
  Serial.read() | The next character, or -1.
`);
