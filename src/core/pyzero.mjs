// The beginners' libraries gpiozero, for a Raspberry Pi, and picozero, for a Pico, written in Python for the simulator.
// They have the names of the real ones, after the documentation at gpiozero.readthedocs.io and picozero.readthedocs.io, but are short versions of our own.

export const gpiozero = `
import machine, time, _thread
Pin = machine.Pin
_all = []
_taken = {}
class GPIOZeroError(Exception): pass
class DeviceClosed(GPIOZeroError): pass
class BadPinFactory(GPIOZeroError): pass
class GPIODeviceError(GPIOZeroError): pass
class GPIOPinInUse(GPIODeviceError): pass
class GPIOPinMissing(GPIODeviceError, ValueError): pass
class BadEventHandler(GPIOZeroError, ValueError): pass
class OutputDeviceError(GPIODeviceError): pass
class OutputDeviceBadValue(OutputDeviceError, ValueError): pass
class PinInvalidPin(GPIOZeroError, ValueError): pass
def _number(pin):
    if pin is None: raise GPIOPinMissing('No pin given')
    n = pin
    if isinstance(pin, str):
        s = pin.upper()
        if s.startswith('GPIO'): n = int(s[4:])
        elif s.startswith('BCM'): n = int(s[3:])
        elif s.startswith('BOARD'): n = machine._header(int(s[5:]))
        elif s.startswith('J8:'): n = machine._header(int(s[3:]))
        elif s.isdigit(): n = int(s)
        else: n = None
    if n is None or not 0 <= n <= 27: raise PinInvalidPin(repr(pin) + ' is not a valid pin name')
    return n
def _call(fn, device):
    if fn is None: return
    if machine._parameters(fn): fn(device)
    else: fn()
def _shutdown():
    for d in list(_all): d.close()
class Device:
    pin_factory = None
    def __init__(self):
        self.closed = False
        self._timer = None
        self._source = None
        self._feeding = 0
        self.source_delay = 0.01
        _all.append(self)
    def _open(self, pin, *args, **more):
        n = _number(pin)
        if n in _taken:
            _all.remove(self)
            raise GPIOPinInUse('pin GPIO' + str(n) + ' is already in use by ' + repr(_taken[n]))
        _taken[n] = self
        p = Pin(n, *args, **more)
        p.number = n
        return p
    def _every(self, seconds, fn):
        self._still()
        self._timer = machine.Timer(period=max(1, int(seconds * 1000)), callback=fn)
    def _after(self, seconds, fn):
        self._still()
        self._timer = machine.Timer(mode=machine.Timer.ONE_SHOT, period=max(1, int(seconds * 1000)), callback=fn)
    def _still(self):
        if self._timer:
            self._timer.deinit()
            self._timer = None
    def close(self):
        if self.closed: return
        self._still()
        self._feeding += 1
        self.closed = True
        if self in _all: _all.remove(self)
        for n in [n for n in _taken if _taken[n] is self]:
            Pin(n).irq(None)
            Pin(n, Pin.IN, None)
            del _taken[n]
    def __enter__(self): return self
    def __exit__(self, *e): self.close()
    def __repr__(self):
        name = '<gpiozero.' + type(self).__name__ + ' object'
        if self.closed: return name + ' closed>'
        pin = getattr(self, 'pin', None)
        if pin is None: return name + '>'
        name += ' on pin GPIO' + str(pin.number)
        if hasattr(self, 'active_high'): name += ', active_high=' + str(self.active_high)
        elif hasattr(self, 'pull_up'): name += ', pull_up=' + str(self.pull_up)
        return name + ', is_active=' + str(self.is_active) + '>'
    @property
    def is_active(self): return bool(self.value)
    @property
    def values(self):
        while not self.closed: yield self.value
    # a device follows its source: another device, or whatever gives values one after another
    @property
    def source(self): return self._source
    @source.setter
    def source(self, v):
        self._feeding += 1
        self._source = v
        if v is not None: _thread.start_new_thread(self._feed, (v.values if hasattr(v, 'values') else v, self._feeding))
    def _feed(self, values, turn):
        for v in values:
            if self._feeding != turn: return
            self._follow(v)
            time.sleep(self.source_delay)
    def _follow(self, v): self.value = v
class CompositeDevice(Device):
    def __init__(self, *args, _order=None, pin_factory=None, **named):
        super().__init__()
        names = list(_order or named)
        self.all_devices = tuple(args) + tuple(named[n] for n in names)
        self._names = dict(zip(names, self.all_devices[len(args):]))
        for n in names: setattr(self, n, named[n])
    def __len__(self): return len(self.all_devices)
    def __getitem__(self, i): return self.all_devices[i]
    def __iter__(self): return iter(self.all_devices)
    @property
    def value(self): return tuple(d.value for d in self.all_devices)
    @property
    def is_active(self): return any(d.is_active for d in self.all_devices)
    def close(self):
        for d in self.all_devices: d.close()
        super().close()
class GPIODevice(Device): pass
class DigitalOutputDevice(GPIODevice):
    def __init__(self, pin=None, *, active_high=True, initial_value=False, pin_factory=None):
        super().__init__()
        self.active_high = active_high
        if initial_value is None: self.pin = self._open(pin, Pin.OUT)
        else: self.pin = self._open(pin, Pin.OUT, value=bool(initial_value) == active_high)
    def _write(self, v):
        if self.closed: raise DeviceClosed(type(self).__name__ + ' is closed or uninitialized')
        self.pin.value(bool(v) == self.active_high)
    @property
    def value(self): return int(bool(self.pin.value()) == self.active_high)
    @value.setter
    def value(self, v):
        self._still()
        self._write(v)
    def on(self): self.value = 1
    def off(self): self.value = 0
    def toggle(self): self.value = not self.value
    def blink(self, on_time=1, off_time=1, n=None, background=True):
        self._still()
        if not background:
            k = 0
            while n is None or k < n:
                self._write(1)
                time.sleep(on_time)
                self._write(0)
                time.sleep(off_time)
                k += 1
            return
        self._left = n
        self._write(1)
        def low(t):
            self._write(0)
            if self._left is not None:
                self._left -= 1
                if self._left <= 0: return
            self._after(off_time, high)
        def high(t):
            self._write(1)
            self._after(on_time, low)
        self._after(on_time, low)
class OutputDevice(DigitalOutputDevice):
    pass
class LED(DigitalOutputDevice):
    @property
    def is_lit(self): return self.is_active
class Buzzer(DigitalOutputDevice):
    def beep(self, on_time=1, off_time=1, n=None, background=True): self.blink(on_time, off_time, n, background)
class PWMOutputDevice(GPIODevice):
    def __init__(self, pin=None, *, active_high=True, initial_value=0, frequency=100, pin_factory=None):
        super().__init__()
        self.active_high = active_high
        self._value = initial_value
        self.pin = self._open(pin)
        self.pwm = machine.PWM(self.pin, freq=frequency)
        self._write(initial_value)
    def _write(self, v):
        if self.closed: raise DeviceClosed(type(self).__name__ + ' is closed or uninitialized')
        if not 0 <= v <= 1: raise OutputDeviceBadValue('PWM value must be between 0 and 1')
        self._value = v
        self.pwm.duty_u16(int((v if self.active_high else 1 - v) * 65535))
    @property
    def value(self): return self._value
    @value.setter
    def value(self, v):
        self._still()
        self._write(v)
    @property
    def frequency(self): return self.pwm.freq()
    @frequency.setter
    def frequency(self, v): self.pwm.freq(v)
    @property
    def is_active(self): return self._value > 0
    def on(self): self.value = 1
    def off(self): self.value = 0
    def toggle(self): self.value = 1 - self._value
    def close(self):
        if not self.closed: self.pwm.deinit()
        super().close()
    def blink(self, on_time=1, off_time=1, fade_in_time=0, fade_out_time=0, n=None, background=True):
        self._play(_fades(on_time, off_time, fade_in_time, fade_out_time), n, background)
    def pulse(self, fade_in_time=1, fade_out_time=1, n=None, background=True): self.blink(0, 0, fade_in_time, fade_out_time, n, background)
    def _play(self, steps, n, background):
        self._still()
        if not background:
            k = 0
            while n is None or k < n:
                for v, t in steps:
                    self._write(v)
                    time.sleep(t)
                k += 1
            return
        self._at = 0
        self._left = n
        def go(t=None):
            if self._at == len(steps):
                self._at = 0
                if self._left is not None:
                    self._left -= 1
                    if self._left <= 0: return
            v, wait = steps[self._at]
            self._at += 1
            self._write(v)
            self._after(wait, go)
        go()
def _fades(on_time, off_time, fade_in_time, fade_out_time):
    steps = []
    if fade_in_time: steps += [(i / (25 * fade_in_time), 0.04) for i in range(int(25 * fade_in_time))]
    steps.append((1, on_time))
    if fade_out_time: steps += [(1 - i / (25 * fade_out_time), 0.04) for i in range(int(25 * fade_out_time))]
    steps.append((0, off_time))
    return [s for s in steps if s[1]]
class PWMLED(PWMOutputDevice):
    @property
    def is_lit(self): return self.is_active
class RGBLED(Device):
    def __init__(self, red=None, green=None, blue=None, *, active_high=True, initial_value=(0, 0, 0), pwm=True, pin_factory=None):
        super().__init__()
        self.leds = [(PWMLED if pwm else LED)(p, active_high=active_high) for p in (red, green, blue)]
        self._pwm = pwm
        self.value = initial_value
    def close(self):
        for led in self.leds: led.close()
        super().close()
    @property
    def value(self): return tuple(l.value for l in self.leds)
    @value.setter
    def value(self, v):
        self._still()
        self._write(v)
    def _write(self, v):
        for led, x in zip(self.leds, v): led.value = x
    color = value
    @property
    def red(self): return self.leds[0].value
    @red.setter
    def red(self, v): self.value = (v, self.green, self.blue)
    @property
    def green(self): return self.leds[1].value
    @green.setter
    def green(self, v): self.value = (self.red, v, self.blue)
    @property
    def blue(self): return self.leds[2].value
    @blue.setter
    def blue(self, v): self.value = (self.red, self.green, v)
    @property
    def is_active(self): return any(self.value)
    is_lit = is_active
    def on(self): self.value = (1, 1, 1)
    def off(self): self.value = (0, 0, 0)
    def toggle(self): self.value = tuple(1 - x for x in self.value)
    def blink(self, on_time=1, off_time=1, fade_in_time=0, fade_out_time=0, on_color=(1, 1, 1), off_color=(0, 0, 0), n=None, background=True):
        if (fade_in_time or fade_out_time) and not self._pwm: raise ValueError('fade_in_time and fade_out_time must be 0 with non-PWM RGBLEDs')
        steps = [(tuple(b + (a - b) * k for a, b in zip(on_color, off_color)), t) for k, t in _fades(on_time, off_time, fade_in_time, fade_out_time)]
        PWMOutputDevice._play(self, steps, n, background)
    def pulse(self, fade_in_time=1, fade_out_time=1, on_color=(1, 1, 1), off_color=(0, 0, 0), n=None, background=True):
        self.blink(0, 0, fade_in_time, fade_out_time, on_color, off_color, n, background)
class DigitalInputDevice(GPIODevice):
    def __init__(self, pin=None, *, pull_up=False, active_state=None, bounce_time=None, pin_factory=None):
        super().__init__()
        self.pull_up = pull_up
        if pull_up is None and active_state is None: raise PinInvalidPin('Pin ' + str(pin) + ' is defined as floating, but "active_state" is not defined')
        pull = None if pull_up is None else Pin.PULL_UP if pull_up else Pin.PULL_DOWN
        self.pin = self._open(pin, Pin.IN, pull)
        self._high = (not pull_up) if pull_up is not None else bool(active_state)
        self._bounce = bounce_time or 0
        self._since = -10
        self._changed_at = time.monotonic()
        self.when_activated = None
        self.when_deactivated = None
        self._was = self.value
        self.pin.irq(self._changed)
    def _changed(self, pin):
        now = time.monotonic()
        v = self.value
        if v == self._was or now - self._since < self._bounce: return
        self._since = self._changed_at = now
        self._was = v
        self._edge(v)
    def _edge(self, v): _call(self.when_activated if v else self.when_deactivated, self)
    @property
    def value(self): return int(bool(self.pin.value()) == self._high)
    @property
    def active_time(self): return time.monotonic() - self._changed_at if self.value else None
    @property
    def inactive_time(self): return None if self.value else time.monotonic() - self._changed_at
    def _wait(self, want, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.is_active != want:
            if end is not None and time.monotonic() > end: return False
            time.sleep(0.001)
        return True
    def wait_for_active(self, timeout=None): return self._wait(True, timeout)
    def wait_for_inactive(self, timeout=None): return self._wait(False, timeout)
InputDevice = DigitalInputDevice
class Button(DigitalInputDevice):
    def __init__(self, pin=None, *, pull_up=True, active_state=None, bounce_time=None, hold_time=1, hold_repeat=False, pin_factory=None):
        self.hold_time = hold_time
        self.hold_repeat = hold_repeat
        self.when_held = None
        self.is_held = False
        self._held_from = None
        super().__init__(pin, pull_up=pull_up, active_state=active_state, bounce_time=bounce_time)
    def _edge(self, v):
        if v: self._after(self.hold_time, self._hold)
        else:
            self._still()
            self.is_held = False
            self._held_from = None
        _call(self.when_activated if v else self.when_deactivated, self)
    def _hold(self, t):
        if not self.is_held: self._held_from = time.monotonic()
        self.is_held = True
        _call(self.when_held, self)
        if self.hold_repeat: self._after(self.hold_time, self._hold)
    @property
    def held_time(self): return None if self._held_from is None else time.monotonic() - self._held_from
    @property
    def pressed_time(self): return self.active_time
    @property
    def is_pressed(self): return self.is_active
    @property
    def when_pressed(self): return self.when_activated
    @when_pressed.setter
    def when_pressed(self, fn): self.when_activated = fn
    @property
    def when_released(self): return self.when_deactivated
    @when_released.setter
    def when_released(self, fn): self.when_deactivated = fn
    def wait_for_press(self, timeout=None): return self._wait(True, timeout)
    def wait_for_release(self, timeout=None): return self._wait(False, timeout)
class SmoothedInputDevice(DigitalInputDevice):
    def __init__(self, pin=None, *, pull_up=False, active_state=None, threshold=0.5, queue_len=5, sample_wait=0.0, partial=False, pin_factory=None):
        self.threshold = threshold
        self.queue_len = queue_len
        super().__init__(pin, pull_up=pull_up, active_state=active_state)
class MotionSensor(SmoothedInputDevice):
    def __init__(self, pin=None, *, pull_up=False, active_state=None, queue_len=1, sample_rate=10, threshold=0.5, partial=False, pin_factory=None):
        super().__init__(pin, pull_up=pull_up, active_state=active_state, threshold=threshold, queue_len=queue_len)
    @property
    def motion_detected(self): return self.is_active
    @property
    def when_motion(self): return self.when_activated
    @when_motion.setter
    def when_motion(self, fn): self.when_activated = fn
    @property
    def when_no_motion(self): return self.when_deactivated
    @when_no_motion.setter
    def when_no_motion(self, fn): self.when_deactivated = fn
    def wait_for_motion(self, timeout=None): return self._wait(True, timeout)
    def wait_for_no_motion(self, timeout=None): return self._wait(False, timeout)
class LineSensor(SmoothedInputDevice):
    # the pin is low over a black line, and value is 1 when there is none
    def __init__(self, pin=None, *, pull_up=False, active_state=None, queue_len=5, sample_rate=100, threshold=0.5, partial=False, pin_factory=None):
        super().__init__(pin, pull_up=pull_up, active_state=active_state, threshold=threshold, queue_len=queue_len)
    @property
    def line_detected(self): return not self.is_active
    @property
    def when_no_line(self): return self.when_activated
    @when_no_line.setter
    def when_no_line(self, fn): self.when_activated = fn
    @property
    def when_line(self): return self.when_deactivated
    @when_line.setter
    def when_line(self, fn): self.when_deactivated = fn
    def wait_for_line(self, timeout=None): return self._wait(False, timeout)
    def wait_for_no_line(self, timeout=None): return self._wait(True, timeout)
class LightSensor(GPIODevice):
    # a light resistor charges a capacitor; the sooner it is full, the brighter it is
    def __init__(self, pin=None, *, queue_len=5, charge_time_limit=0.01, threshold=0.1, partial=False, pin_factory=None):
        super().__init__()
        self.pin = self._open(pin, Pin.IN)
        self.charge_time_limit = charge_time_limit
        self.threshold = threshold
        self.when_light = None
        self.when_dark = None
        _thread.start_new_thread(self._look, ())
    def _look(self):
        was = None
        while not self.closed:
            if self.when_light or self.when_dark:
                now = self.light_detected
                if was is not None and now != was: _call(self.when_light if now else self.when_dark, self)
                was = now
            time.sleep(0.05)
    @property
    def value(self):
        self.pin.init(Pin.OUT, value=0)
        time.sleep(0.01)
        self.pin.init(Pin.IN)
        us = machine._until(self.pin, 1, int(self.charge_time_limit * 1000000))
        return 0 if us < 0 else 1 - us / (self.charge_time_limit * 1000000)
    @property
    def light_detected(self): return self.value > self.threshold
    @property
    def is_active(self): return self.light_detected
    def wait_for_light(self, timeout=None): return DigitalInputDevice._wait(self, True, timeout)
    def wait_for_dark(self, timeout=None): return DigitalInputDevice._wait(self, False, timeout)
class DistanceSensor(Device):
    def __init__(self, echo=None, trigger=None, *, queue_len=9, max_distance=1, threshold_distance=0.3, partial=False, pin_factory=None):
        super().__init__()
        self.echo = self._open(echo, Pin.IN)
        self.trigger = self._open(trigger, Pin.OUT, value=0)
        if max_distance <= 0: raise ValueError('invalid maximum distance (must be positive)')
        self.max_distance = max_distance
        self.threshold_distance = threshold_distance
        self._near = None
        self._far = None
        self._looking = False
        self._busy = _thread.allocate_lock()
    @property
    def distance(self):
        with self._busy:
            self.trigger.value(1)
            time.sleep(0.00001)
            self.trigger.value(0)
            us = machine.time_pulse_us(self.echo, 1, 40000)
            time.sleep(0.06)
        return self.max_distance if us < 0 else min(self.max_distance, us * 0.0001715)
    @property
    def value(self): return self.distance / self.max_distance
    @property
    def threshold(self): return self.threshold_distance / self.max_distance
    @property
    def is_active(self): return self.distance < self.threshold_distance
    in_range = is_active
    def _look(self):
        was = None
        while not self.closed:
            now = self.is_active
            if was is not None and now != was or was is None and now: _call(self._near if now else self._far, self)
            was = now
    def _start(self):
        if not self._looking:
            self._looking = True
            _thread.start_new_thread(self._look, ())
    @property
    def when_in_range(self): return self._near
    @when_in_range.setter
    def when_in_range(self, fn):
        self._near = fn
        self._start()
    @property
    def when_out_of_range(self): return self._far
    @when_out_of_range.setter
    def when_out_of_range(self, fn):
        self._far = fn
        self._start()
    def wait_for_in_range(self, timeout=None): return DigitalInputDevice._wait(self, True, timeout)
    def wait_for_out_of_range(self, timeout=None): return DigitalInputDevice._wait(self, False, timeout)
class RotaryEncoder(Device):
    def __init__(self, a=None, b=None, *, bounce_time=None, max_steps=16, threshold_steps=(0, 0), wrap=False, pin_factory=None):
        super().__init__()
        self.a = self._open(a, Pin.IN, Pin.PULL_UP)
        self.b = self._open(b, Pin.IN, Pin.PULL_UP)
        self.max_steps = max_steps
        self.threshold_steps = threshold_steps
        self.wrap = wrap
        self._steps = 0
        self._quarters = 0
        self._state = self._read()
        self.when_rotated = None
        self.when_rotated_clockwise = None
        self.when_rotated_counter_clockwise = None
        self.when_activated = None
        self.when_deactivated = None
        self.a.irq(self._turned)
        self.b.irq(self._turned)
    def _read(self): return (1 - self.a.value()) << 1 | (1 - self.b.value())
    def _turned(self, pin):
        now = self._read()
        way = {(0, 2): 1, (2, 3): 1, (3, 1): 1, (1, 0): 1, (0, 1): -1, (1, 3): -1, (3, 2): -1, (2, 0): -1}.get((self._state, now), 0)
        self._state = now
        self._quarters += way
        if now: return
        way = 1 if self._quarters > 1 else -1 if self._quarters < -1 else 0
        self._quarters = 0
        if way: self._step(way)
    def _step(self, way):
        was = self.is_active
        n = self._steps + way
        if self.max_steps and abs(n) > self.max_steps:
            if self.wrap: n = -self.max_steps if way > 0 else self.max_steps
            else: n -= way
        self._steps = n
        _call(self.when_rotated, self)
        _call(self.when_rotated_clockwise if way > 0 else self.when_rotated_counter_clockwise, self)
        if self.is_active != was: _call(self.when_activated if self.is_active else self.when_deactivated, self)
    @property
    def steps(self): return self._steps
    @steps.setter
    def steps(self, n): self._steps = max(-self.max_steps, min(self.max_steps, int(n))) if self.max_steps else int(n)
    @property
    def value(self): return self._steps / self.max_steps if self.max_steps else 0
    @value.setter
    def value(self, v): self.steps = v * self.max_steps
    @property
    def is_active(self): return self.threshold_steps[0] <= self._steps <= self.threshold_steps[1]
    def wait_for_rotate(self, timeout=None):
        was = self._steps
        end = None if timeout is None else time.monotonic() + timeout
        while self._steps == was:
            if end is not None and time.monotonic() > end: return False
            time.sleep(0.001)
        return True
class Servo(Device):
    def __init__(self, pin=None, *, initial_value=0, min_pulse_width=0.001, max_pulse_width=0.002, frame_width=0.02, pin_factory=None):
        super().__init__()
        if min_pulse_width >= max_pulse_width: raise ValueError('min_pulse_width must be less than max_pulse_width')
        if max_pulse_width >= frame_width: raise ValueError('max_pulse_width must be less than frame_width')
        self.min_pulse_width = min_pulse_width
        self.max_pulse_width = max_pulse_width
        self.frame_width = frame_width
        self.pin = self._open(pin)
        self.pwm = machine.PWM(self.pin, freq=round(1 / frame_width))
        self._value = None
        if initial_value is not None: self.value = initial_value
    @property
    def value(self): return self._value
    @value.setter
    def value(self, v):
        if v is None:
            self.detach()
            return
        if not -1 <= v <= 1: raise OutputDeviceBadValue('Servo value must be between -1 and 1, or None')
        self._value = v
        self.pwm.duty_ns(int(self.pulse_width * 1e9))
    @property
    def pulse_width(self): return None if self._value is None else self.min_pulse_width + (self._value + 1) / 2 * (self.max_pulse_width - self.min_pulse_width)
    @property
    def is_active(self): return self._value is not None
    def min(self): self.value = -1
    def mid(self): self.value = 0
    def max(self): self.value = 1
    def detach(self):
        self._value = None
        self.pwm.duty_ns(0)
class AngularServo(Servo):
    def __init__(self, pin=None, *, initial_angle=0, min_angle=-90, max_angle=90, min_pulse_width=0.001, max_pulse_width=0.002, frame_width=0.02, pin_factory=None):
        self.min_angle = min_angle
        self.max_angle = max_angle
        super().__init__(pin, initial_value=None, min_pulse_width=min_pulse_width, max_pulse_width=max_pulse_width, frame_width=frame_width)
        if initial_angle is not None: self.angle = initial_angle
    @property
    def angle(self): return None if self._value is None else (self._value + 1) / 2 * (self.max_angle - self.min_angle) + self.min_angle
    @angle.setter
    def angle(self, a): self.value = None if a is None else (a - self.min_angle) / (self.max_angle - self.min_angle) * 2 - 1
class Motor(CompositeDevice):
    def __init__(self, forward=None, backward=None, *, enable=None, pwm=True, pin_factory=None):
        kind = PWMOutputDevice if pwm else DigitalOutputDevice
        self._pwm = pwm
        self.forward_device = kind(forward)
        self.backward_device = kind(backward)
        more = () if enable is None else (DigitalOutputDevice(enable, initial_value=True),)
        super().__init__(self.forward_device, self.backward_device, *more)
        if more: self.enable_device = more[0]
    @property
    def value(self): return self.forward_device.value - self.backward_device.value
    @value.setter
    def value(self, v):
        if not -1 <= v <= 1: raise OutputDeviceBadValue('Motor value must be between -1 and 1')
        if not self._pwm and v not in (-1, 0, 1): raise ValueError('Motor value must be -1, 0, or 1 with non-PWM Motors')
        self.forward_device.value = max(0, v)
        self.backward_device.value = max(0, -v)
    @property
    def is_active(self): return self.value != 0
    def forward(self, speed=1): self.value = speed
    def backward(self, speed=1): self.value = -speed
    def reverse(self): self.value = -self.value
    def stop(self): self.value = 0
class PhaseEnableMotor(CompositeDevice):
    def __init__(self, phase=None, enable=None, *, pwm=True, pin_factory=None):
        self.phase_device = DigitalOutputDevice(phase)
        self.enable_device = (PWMOutputDevice if pwm else DigitalOutputDevice)(enable)
        super().__init__(self.phase_device, self.enable_device)
    @property
    def value(self): return -self.enable_device.value if self.phase_device.is_active else self.enable_device.value
    @value.setter
    def value(self, v):
        self.enable_device.off()
        self.phase_device.value = v < 0
        self.enable_device.value = abs(v)
    @property
    def is_active(self): return self.value != 0
    def forward(self, speed=1): self.value = speed
    def backward(self, speed=1): self.value = -speed
    def reverse(self): self.value = -self.value
    def stop(self): self.enable_device.off()
class Robot(CompositeDevice):
    kind = Motor
    def __init__(self, left=None, right=None, *, pwm=True, pin_factory=None):
        make = lambda m: m if isinstance(m, Device) else self.kind(*m, pwm=pwm)
        super().__init__(left_motor=make(left), right_motor=make(right))
    @property
    def value(self): return (self.left_motor.value, self.right_motor.value)
    @value.setter
    def value(self, v): self.left_motor.value, self.right_motor.value = v
    def _go(self, speed, way, curve_left, curve_right):
        if curve_left and curve_right: raise ValueError("curve_left and curve_right can't be used at the same time")
        self.value = (way * speed * (1 - curve_left), way * speed * (1 - curve_right))
    def forward(self, speed=1, *, curve_left=0, curve_right=0): self._go(speed, 1, curve_left, curve_right)
    def backward(self, speed=1, *, curve_left=0, curve_right=0): self._go(speed, -1, curve_left, curve_right)
    def left(self, speed=1): self.value = (-speed, speed)
    def right(self, speed=1): self.value = (speed, -speed)
    def reverse(self): self.value = tuple(-v for v in self.value)
    def stop(self): self.value = (0, 0)
class PhaseEnableRobot(Robot): kind = PhaseEnableMotor
class LEDCollection(CompositeDevice):
    def __init__(self, *args, pwm=False, active_high=True, initial_value=False, _order=None, pin_factory=None, **named):
        make = lambda p: p if isinstance(p, Device) else (PWMLED if pwm else LED)(p, active_high=active_high, initial_value=initial_value)
        super().__init__(*[make(p) for p in args], _order=_order, **{n: make(p) for n, p in named.items()})
    @property
    def leds(self): return tuple(x for d in self.all_devices for x in (d.leds if isinstance(d, LEDCollection) else (d,)))
class LEDBoard(LEDCollection):
    @property
    def value(self): return tuple(d.value for d in self.all_devices)
    @value.setter
    def value(self, v):
        for d, x in zip(self.all_devices, v): d.value = x
    @property
    def is_lit(self): return self.is_active
    def _each(self, what, which):
        for i in which or range(len(self.all_devices)): getattr(self.all_devices[i], what)()
    def on(self, *which): self._each('on', which)
    def off(self, *which): self._each('off', which)
    def toggle(self, *which): self._each('toggle', which)
    def blink(self, on_time=1, off_time=1, fade_in_time=0, fade_out_time=0, n=None, background=True):
        for i, led in enumerate(self.leds):
            last = background or i == len(self.leds) - 1
            if isinstance(led, PWMLED): led.blink(on_time, off_time, fade_in_time, fade_out_time, n, background or not last)
            else: led.blink(on_time, off_time, n, background or not last)
    def pulse(self, fade_in_time=1, fade_out_time=1, n=None, background=True): self.blink(0, 0, fade_in_time, fade_out_time, n, background)
class LEDBarGraph(LEDCollection):
    def __init__(self, *pins, pwm=False, active_high=True, initial_value=0.0, pin_factory=None):
        super().__init__(*pins, pwm=pwm, active_high=active_high)
        self._pwm = pwm
        self.value = initial_value
    @property
    def lit_count(self): return self.value * len(self)
    @lit_count.setter
    def lit_count(self, n): self.value = n / len(self)
    @property
    def value(self): return self._value
    @value.setter
    def value(self, v):
        if not -1 <= v <= 1: raise OutputDeviceBadValue('LEDBarGraph value must be between -1 and 1')
        self._value = v
        leds = self.leds if v >= 0 else self.leds[::-1]
        for i, led in enumerate(leds):
            x = abs(v) * len(leds) - i
            led.value = max(0, min(1, x)) if self._pwm else x >= 1
class TrafficLights(LEDBoard):
    def __init__(self, red=None, amber=None, green=None, *, pwm=False, initial_value=False, yellow=None, pin_factory=None):
        super().__init__(red=red, amber=yellow if amber is None else amber, green=green, pwm=pwm, initial_value=initial_value, _order=('red', 'amber', 'green'))
        self.yellow = self.amber
class ButtonBoard(CompositeDevice):
    def __init__(self, *args, pull_up=True, active_state=None, bounce_time=None, hold_time=1, hold_repeat=False, _order=None, pin_factory=None, **named):
        make = lambda p: p if isinstance(p, Device) else Button(p, pull_up=pull_up, active_state=active_state, bounce_time=bounce_time, hold_time=hold_time, hold_repeat=hold_repeat)
        super().__init__(*[make(p) for p in args], _order=_order, **{n: make(p) for n, p in named.items()})
        self.when_pressed = None
        self.when_released = None
        self._was = self.is_active
        for d in self.all_devices:
            d.pin.irq(lambda pin, d=d: self._any(pin, d))
    def _any(self, pin, d):
        d._changed(pin)
        now = self.is_active
        if now != self._was:
            self._was = now
            _call(self.when_pressed if now else self.when_released, self)
    @property
    def is_pressed(self): return self.is_active
    def wait_for_press(self, timeout=None): return DigitalInputDevice._wait(self, True, timeout)
    def wait_for_release(self, timeout=None): return DigitalInputDevice._wait(self, False, timeout)
_SEGMENTS = {'0': 0x3f, '1': 0x06, '2': 0x5b, '3': 0x4f, '4': 0x66, '5': 0x6d, '6': 0x7d, '7': 0x07, '8': 0x7f, '9': 0x6f,
    'A': 0x77, 'B': 0x7c, 'C': 0x39, 'D': 0x5e, 'E': 0x79, 'F': 0x71, 'G': 0x3d, 'H': 0x76, 'I': 0x30, 'J': 0x1e, 'L': 0x38,
    'N': 0x37, 'O': 0x3f, 'P': 0x73, 'Q': 0x67, 'R': 0x50, 'S': 0x6d, 'T': 0x78, 'U': 0x3e, 'Y': 0x6e, 'Z': 0x5b, '-': 0x40, ' ': 0}
class LEDCharDisplay(LEDCollection):
    # seven segments, a to g
    def __init__(self, *pins, dp=None, font=None, pwm=False, active_high=True, initial_value=' ', pin_factory=None):
        super().__init__(*pins, *(() if dp is None else (dp,)), pwm=pwm, active_high=active_high)
        self._dp = dp is not None
        self.font = font
        self.value = initial_value
    @property
    def value(self): return self._value
    @value.setter
    def value(self, c):
        shape = self.font.get(c[0]) if self.font else _SEGMENTS.get(c[0], _SEGMENTS.get(c[0].upper()))
        if shape is None: raise ValueError('no shape for ' + repr(c))
        self._value = c
        for i in range(7): self.leds[i].value = shape[i] if self.font else shape >> i & 1
        if self._dp: self.leds[7].value = c[1:] == '.'
    @property
    def is_active(self): return any(l.value for l in self.leds)
    def off(self): self.value = ' '
_NOTES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
class Tone:
    def __init__(self, value=None, *, frequency=None, midi=None, note=None):
        if isinstance(value, Tone): frequency = value.frequency
        elif isinstance(value, str): note = value
        elif value is not None:
            if 0 < value < 128: midi = value
            else: frequency = value
        if note is not None:
            midi = _NOTES[note[0].upper()] + (int(note[-1]) + 1) * 12 + (1 if note[1] in '#s' else -1 if note[1] == 'b' else 0)
        self.frequency = 440 * 2 ** ((midi - 69) / 12) if midi is not None else float(frequency)
    @classmethod
    def from_frequency(cls, f): return cls(frequency=f)
    @classmethod
    def from_midi(cls, n): return cls(midi=n)
    @classmethod
    def from_note(cls, n): return cls(note=n)
    def __float__(self): return self.frequency
    def __repr__(self): return '<Tone frequency={:.2f}Hz>'.format(self.frequency)
class TonalBuzzer(Device):
    def __init__(self, pin=None, *, initial_value=None, mid_tone='A4', octaves=1, pin_factory=None):
        super().__init__()
        self.octaves = octaves
        self.mid_tone = Tone(mid_tone)
        self.min_tone = Tone(frequency=self.mid_tone.frequency / 2 ** octaves)
        self.max_tone = Tone(frequency=self.mid_tone.frequency * 2 ** octaves)
        self.pin = self._open(pin)
        self.pwm = machine.PWM(self.pin, freq=440)
        self.tone = None
        self.value = initial_value
    def play(self, tone):
        if tone is None: self.value = None
        else:
            tone = Tone(tone)
            if not self.min_tone.frequency - 0.5 <= tone.frequency <= self.max_tone.frequency + 0.5: raise ValueError("tone is out of the device's range")
            self.tone = tone
            self.pwm.freq(round(tone.frequency))
            self.pwm.duty_u16(32768)
    def stop(self): self.value = None
    @property
    def value(self): return None if self.tone is None else _log2(self.tone.frequency / self.mid_tone.frequency) / self.octaves
    @value.setter
    def value(self, v):
        if v is None:
            self.tone = None
            self.pwm.duty_u16(0)
        else: self.play(Tone(frequency=self.mid_tone.frequency * 2 ** (v * self.octaves)))
    @property
    def is_active(self): return self.tone is not None
def _log2(x):
    import math
    return math.log2(x)
class SPIDevice(Device): pass
class _MCP(SPIDevice):
    bits = 10
    channels = 8
    def __init__(self, channel=0, differential=False, max_voltage=3.3, select_pin=8, device=0, port=0, pin_factory=None, **more):
        super().__init__()
        if not 0 <= channel < self.channels: raise ValueError('channel must be between 0 and ' + str(self.channels - 1))
        self.channel = channel
        self.differential = differential
        self.max_voltage = max_voltage
        self.cs = Pin(7 if device else select_pin, Pin.OUT, value=1)
        self.spi = machine.SPI(0, baudrate=1000000)
    @property
    def raw_value(self):
        b = bytearray(3)
        ask = (1, (0 if self.differential else 0x80) | self.channel << 4, 0)
        if self.bits == 12: ask = (4 | (0 if self.differential else 2) | self.channel >> 2, (self.channel & 3) << 6, 0)
        self.cs.value(0)
        self.spi.write_readinto(bytes(ask), b)
        self.cs.value(1)
        return (b[1] << 8 | b[2]) & ((1 << self.bits) - 1)
    @property
    def value(self): return self.raw_value / ((1 << self.bits) - 1)
    @property
    def voltage(self): return self.value * self.max_voltage
class MCP3008(_MCP): pass
class MCP3004(_MCP): channels = 4
class MCP3208(_MCP): bits = 12
class MCP3204(_MCP):
    bits = 12
    channels = 4
class _Watcher(Device):
    # something inside the computer that is looked at now and then
    def __init__(self, event_delay):
        super().__init__()
        self.event_delay = event_delay
        self.when_activated = None
        self.when_deactivated = None
        _thread.start_new_thread(self._look, ())
    def _look(self):
        was = None
        while not self.closed:
            now = self.is_active
            if now != was and (was is not None or now): _call(self.when_activated if now else self.when_deactivated, self)
            was = now
            time.sleep(self.event_delay)
class CPUTemperature(_Watcher):
    def __init__(self, sensor_file='/sys/class/thermal/thermal_zone0/temp', *, min_temp=0.0, max_temp=100.0, threshold=80.0, event_delay=5.0, pin_factory=None):
        self.min_temp = min_temp
        self.max_temp = max_temp
        self.threshold = threshold
        super().__init__(event_delay)
    @property
    def temperature(self): return 45.0
    @property
    def value(self): return (self.temperature - self.min_temp) / (self.max_temp - self.min_temp)
    @property
    def is_active(self): return self.temperature > self.threshold
class TimeOfDay(_Watcher):
    def __init__(self, start_time, end_time, *, utc=True, event_delay=5.0, pin_factory=None):
        self.start_time = start_time
        self.end_time = end_time
        super().__init__(event_delay)
    @property
    def value(self):
        now = time.gmtime()[3:6]
        a, b = [(t.hour, t.minute, t.second) for t in (self.start_time, self.end_time)]
        return int(a <= now <= b if a <= b else not b < now < a)
`;

export const gpiozeroTools = `
import random, math
def _values(x): return x.values if hasattr(x, 'values') else x
def negated(v):
    for x in _values(v): yield not x
def inverted(v, input_min=0, input_max=1):
    for x in _values(v): yield input_min + input_max - x
def scaled(v, output_min, output_max, input_min=0, input_max=1):
    for x in _values(v): yield (x - input_min) / (input_max - input_min) * (output_max - output_min) + output_min
def clamped(v, output_min=0, output_max=1):
    for x in _values(v): yield min(max(x, output_min), output_max)
def absoluted(v):
    for x in _values(v): yield abs(x)
def quantized(v, steps, input_min=0, input_max=1):
    size = input_max - input_min
    for x in _values(v): yield input_min + int((x - input_min) / size * steps) / steps * size
def booleanized(v, min_value, max_value, hysteresis=0):
    on = False
    for x in _values(v):
        edge = hysteresis if on else 0
        on = min_value - edge < x < max_value + edge
        yield on
def all_values(*v):
    for x in zip(*[_values(x) for x in v]): yield all(x)
def any_values(*v):
    for x in zip(*[_values(x) for x in v]): yield any(x)
def averaged(*v):
    for x in zip(*[_values(x) for x in v]): yield sum(x) / len(x)
def summed(*v):
    for x in zip(*[_values(x) for x in v]): yield sum(x)
def multiplied(*v):
    for x in zip(*[_values(x) for x in v]):
        p = 1
        for y in x: p *= y
        yield p
def queued(v, qsize):
    q = []
    for x in _values(v):
        q.append(x)
        if len(q) >= qsize: yield q.pop(0)
def smoothed(v, qsize, average=None):
    q = []
    for x in _values(v):
        q.append(x)
        if len(q) >= qsize:
            yield average(q) if average else sum(q) / len(q)
            q.pop(0)
def post_delayed(v, delay):
    import time
    for x in _values(v):
        yield x
        time.sleep(delay)
def pre_delayed(v, delay):
    import time
    for x in _values(v):
        time.sleep(delay)
        yield x
def pre_periodic_filtered(v, block, repeat_after):
    k = 0
    for x in _values(v):
        k += 1
        if k > block and (not repeat_after or (k - block - 1) % (repeat_after + block) < repeat_after): yield x
def zip_values(*devices): return zip(*[_values(d) for d in devices])
def alternating_values(initial_value=False):
    v = initial_value
    while True:
        yield v
        v = not v
def random_values():
    while True: yield random.random()
def sin_values(period=360):
    a = 0
    while True:
        yield math.sin(2 * math.pi * a / period)
        a = (a + 1) % period
def cos_values(period=360):
    a = 0
    while True:
        yield math.cos(2 * math.pi * a / period)
        a = (a + 1) % period
def ramping_values(period=360):
    step = 2 / period
    v = 0
    while True:
        yield min(1, max(0, v))
        v += step
        if v >= 1 or v <= 0: step = -step
`;

export const picozero = `
from machine import Pin, PWM, ADC, Timer, time_pulse_us
from time import sleep, sleep_us, ticks_ms, ticks_us, ticks_diff
class PWMChannelAlreadyInUse(Exception): pass
class EventFailedScheduleQueueFull(Exception): pass
class PinMixin:
    @property
    def pin(self): return self._pin_num
class PinsMixin:
    @property
    def pins(self): return self._pin_nums
# plays pairs of a value and a time in seconds, waiting for the end or in the background
class _Player:
    def __init__(self, device, steps, n, wait):
        self.device = device
        self.steps = steps
        self.n = n
        self.timer = Timer()
        self.running = True
        self.work = self._all()
        if wait:
            while self.running:
                seconds = self._next()
                if seconds: sleep(seconds)
        else: self._go(None)
    def _all(self):
        k = 0
        while self.n is None or k < self.n:
            for step in self.steps(): yield step
            k += 1
    def _next(self):
        step = next(self.work, None)
        if step is None:
            self.running = False
            self.device._write(self.device._nothing)
            return 0
        self.device._write(step[0])
        return step[1]
    def _go(self, t):
        if not self.running: return
        seconds = self._next()
        while self.running and not seconds: seconds = self._next()
        if self.running: self.timer.init(period=max(1, int(seconds * 1000)), mode=Timer.ONE_SHOT, callback=self._go)
    def stop(self):
        self.running = False
        self.timer.deinit()
class OutputDevice:
    _nothing = 0
    def __init__(self, active_high=True, initial_value=False):
        self._player = None
        self.active_high = active_high
        if initial_value is not None: self._write(initial_value)
    @property
    def active_high(self): return self._active_high
    @active_high.setter
    def active_high(self, v): self._active_high = bool(v)
    @property
    def value(self): return self._read()
    @value.setter
    def value(self, v):
        self._stop_change()
        self._write(v)
    def _stop_change(self):
        if self._player:
            self._player.stop()
            self._player = None
    def _start_change(self, steps, n, wait):
        self._stop_change()
        self._player = _Player(self, steps, n, wait)
    def on(self, value=1, t=None, wait=False):
        if t is None: self.value = value
        else: self._start_change(lambda: iter([(value, t)]), 1, wait)
    def off(self): self.value = 0
    @property
    def is_active(self): return bool(self.value)
    def toggle(self):
        if self.is_active: self.off()
        else: self.on()
    def blink(self, on_time=1, off_time=None, n=None, wait=False):
        off_time = on_time if off_time is None else off_time
        self._start_change(lambda: iter([(1, on_time), (0, off_time)]), n, wait)
    def close(self): self.value = 0
class DigitalOutputDevice(OutputDevice, PinMixin):
    def __init__(self, pin, active_high=True, initial_value=False):
        self._pin_num = pin
        self._pin = Pin(pin, Pin.OUT)
        super().__init__(active_high, initial_value)
    def _write(self, v): self._pin.value(bool(v) == self._active_high)
    def _read(self): return int(bool(self._pin.value()) == self._active_high)
    def close(self):
        super().close()
        self._pin = None
class DigitalLED(DigitalOutputDevice):
    @property
    def is_lit(self): return self.is_active
class Buzzer(DigitalOutputDevice):
    def beep(self, on_time=1, off_time=None, n=None, wait=False): self.blink(on_time, off_time, n, wait)
class PWMOutputDevice(OutputDevice, PinMixin):
    _used = {}
    def __init__(self, pin, freq=100, duty_factor=65535, active_high=True, initial_value=False):
        channel = (pin // 2 % 8, pin % 2)
        if PWMOutputDevice._used.get(channel, pin) != pin:
            raise PWMChannelAlreadyInUse('PWM channel ' + str(channel[0]) + 'AB'[channel[1]] + ' is already in use by GP' + str(PWMOutputDevice._used[channel]))
        PWMOutputDevice._used[channel] = pin
        self._channel = channel
        self._pin_num = pin
        self._duty_factor = duty_factor
        self._value = 0
        self._pwm = PWM(Pin(pin))
        self._pwm.freq(freq)
        super().__init__(active_high, initial_value)
    def _write(self, v):
        if not 0 <= v <= 1: raise ValueError('value must be between 0 and 1')
        self._value = float(v)
        self._pwm.duty_u16(int(self._duty_factor * (v if self._active_high else 1 - v)))
    def _read(self): return self._value
    @property
    def freq(self): return self._pwm.freq()
    @freq.setter
    def freq(self, hz): self._pwm.freq(hz)
    def blink(self, on_time=1, off_time=None, n=None, wait=False, fade_in_time=0, fade_out_time=None, fps=25):
        off_time = on_time if off_time is None else off_time
        fade_out_time = fade_in_time if fade_out_time is None else fade_out_time
        def steps():
            for i in range(int(fade_in_time * fps)): yield i / (fade_in_time * fps), 1 / fps
            if on_time: yield 1, on_time
            for i in range(int(fade_out_time * fps)): yield 1 - i / (fade_out_time * fps), 1 / fps
            if off_time: yield 0, off_time
        self._start_change(steps, n, wait)
    def pulse(self, fade_in_time=1, fade_out_time=None, n=None, wait=False, fps=25): self.blink(0, 0, n, wait, fade_in_time, fade_out_time, fps)
    def close(self):
        super().close()
        PWMOutputDevice._used.pop(self._channel, None)
        self._pwm.deinit()
class PWMLED(PWMOutputDevice): pass
PWMLED.brightness = PWMLED.value
PWMLED.is_lit = PWMLED.is_active
def LED(pin, pwm=True, active_high=True, initial_value=False):
    if pwm: return PWMLED(pin=pin, active_high=active_high, initial_value=initial_value)
    return DigitalLED(pin=pin, active_high=active_high, initial_value=initial_value)
pico_led = DigitalLED('LED')
class PWMBuzzer(PWMOutputDevice):
    def __init__(self, pin, freq=440, duty_factor=1023, active_high=True, initial_value=False): super().__init__(pin, freq, duty_factor, active_high, initial_value)
PWMBuzzer.volume = PWMBuzzer.value
PWMBuzzer.beep = PWMBuzzer.blink
_NOTES = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
def _hertz(note):
    if note is None or note == '': return None
    if isinstance(note, str):
        n = _NOTES[note[0].lower()] + 12 * (int(note[-1]) + 1)
        if note[1] in '#s': n += 1
        elif len(note) > 2: n -= 1
        return 440 * 2 ** ((n - 69) / 12)
    return 440 * 2 ** ((note - 69) / 12) if 0 < note < 128 else note
class Speaker(OutputDevice, PinMixin):
    _nothing = (None, 0)
    def __init__(self, pin, initial_freq=440, initial_volume=0, duty_factor=1023, active_high=True):
        self._pin_num = pin
        self._buzzer = PWMBuzzer(pin, freq=initial_freq, duty_factor=duty_factor, active_high=active_high, initial_value=False)
        super().__init__(active_high, None)
        self.volume = initial_volume
    def _read(self): return (self.freq, self.volume)
    def _write(self, v):
        if v[0] is not None: self._buzzer.freq = round(v[0])
        self._buzzer._write(v[1])
    @property
    def freq(self): return self._buzzer.freq
    @freq.setter
    def freq(self, hz): self._buzzer.freq = round(hz)
    @property
    def volume(self): return self._buzzer._value
    @volume.setter
    def volume(self, v): self.value = (self.freq, v)
    @property
    def is_active(self): return self.volume > 0
    def on(self, volume=1): self.volume = volume
    def off(self): self.volume = 0
    def blink(self, on_time=1, off_time=None, n=None, wait=False):
        off_time = on_time if off_time is None else off_time
        hz = self.freq
        self._start_change(lambda: iter([((hz, 1), on_time), ((hz, 0), off_time)]), n, wait)
    def beep(self, on_time=1, off_time=None, n=None, wait=False, fade_in_time=0, fade_out_time=None, fps=25): self.blink(on_time, off_time, n, wait)
    def play(self, tune=440, duration=1, volume=1, n=1, wait=True):
        if not isinstance(tune, (list, tuple)): tune = [(tune, duration)]
        elif not isinstance(tune[0], (list, tuple)): tune = [(tune[0], tune[1] if len(tune) > 1 else duration)]
        def steps():
            for note in tune:
                hz = _hertz(note[0])
                seconds = note[1] if len(note) > 1 else duration
                yield (hz, volume if hz else 0), seconds * 0.9
                yield (hz, 0), seconds * 0.1
        self._start_change(steps, n, wait)
    def close(self):
        self._stop_change()
        self._buzzer.close()
class RGBLED(OutputDevice, PinsMixin):
    _nothing = (0, 0, 0)
    def __init__(self, red=None, green=None, blue=None, active_high=True, initial_value=(0, 0, 0), pwm=True):
        self._pin_nums = (red, green, blue)
        self._leds = tuple((PWMLED if pwm else DigitalLED)(p, active_high=active_high) for p in (red, green, blue))
        self._last = initial_value
        super().__init__(active_high, initial_value)
    def _write(self, v):
        if len(v) != 3: raise ValueError('RGB values must be an RGB 3-tuple')
        for led, x in zip(self._leds, v): led._write(x)
    def _read(self): return tuple(led.value for led in self._leds)
    @property
    def color(self): return tuple(round(x * 255) for x in self.value)
    @color.setter
    def color(self, v): self.value = tuple(x / 255 for x in v) if any(x > 1 for x in v) else tuple(v)
    colour = color
    def _one(self, i, x):
        v = list(self.value)
        v[i] = x / 255 if x > 1 else x
        self.value = tuple(v)
    @property
    def red(self): return self.color[0]
    @red.setter
    def red(self, x): self._one(0, x)
    @property
    def green(self): return self.color[1]
    @green.setter
    def green(self, x): self._one(1, x)
    @property
    def blue(self): return self.color[2]
    @blue.setter
    def blue(self, x): self._one(2, x)
    @property
    def is_active(self): return any(self.value)
    is_lit = is_active
    def on(self): self.value = (1, 1, 1)
    def off(self): self.value = (0, 0, 0)
    def invert(self): self.value = tuple(1 - x for x in self.value)
    def toggle(self):
        if self.is_active:
            self._last = self.value
            self.off()
        else: self.value = self._last if any(self._last) else (1, 1, 1)
    def blink(self, on_times=1, fade_times=0, colors=((1, 0, 0), (0, 1, 0), (0, 0, 1)), n=None, wait=False, fps=25):
        k = len(colors)
        spread = lambda t: tuple(t) + (t[-1],) * (k - len(t)) if isinstance(t, (list, tuple)) else (t,) * k
        ons, fades = spread(on_times), spread(fade_times)
        colors = [tuple(x / 255 for x in c) if any(x > 1 for x in c) else c for c in colors]
        def steps():
            for i in range(k):
                a, b = colors[i], colors[(i + 1) % k]
                if ons[i]: yield a, ons[i]
                parts = int(fades[i] * fps)
                for p in range(parts): yield tuple(x + (y - x) * p / parts for x, y in zip(a, b)), 1 / fps
        self._start_change(steps, n, wait)
    def pulse(self, fade_times=1, colors=((0, 0, 0), (1, 0, 0), (0, 0, 0), (0, 1, 0), (0, 0, 0), (0, 0, 1)), n=None, wait=False, fps=25): self.blink(0, fade_times, colors, n, wait, fps)
    def cycle(self, fade_times=1, colors=((1, 0, 0), (0, 1, 0), (0, 0, 1)), n=None, wait=False, fps=25): self.blink(0, fade_times, colors, n, wait, fps)
    def close(self):
        self._stop_change()
        for led in self._leds: led.close()
class Motor(PinsMixin):
    def __init__(self, forward, backward, pwm=True):
        self._pin_nums = (forward, backward)
        kind = PWMOutputDevice if pwm else DigitalOutputDevice
        self._forward, self._backward = kind(forward), kind(backward)
    def on(self, speed=1, t=None, wait=False):
        if speed > 0:
            self._backward.off()
            self._forward.on(speed, t, wait)
        elif speed < 0:
            self._forward.off()
            self._backward.on(-speed, t, wait)
        else: self.off()
    start = on
    def off(self):
        self._forward.off()
        self._backward.off()
    stop = off
    @property
    def value(self): return self._forward.value - self._backward.value
    @value.setter
    def value(self, v): self.on(v)
    def forward(self, speed=1, t=None, wait=False): self.on(speed, t, wait)
    def backward(self, speed=1, t=None, wait=False): self.on(-speed, t, wait)
    def close(self):
        self._forward.close()
        self._backward.close()
class Robot:
    def __init__(self, left, right, pwm=True): self._left, self._right = Motor(*left, pwm=pwm), Motor(*right, pwm=pwm)
    @property
    def left_motor(self): return self._left
    @property
    def right_motor(self): return self._right
    @property
    def value(self): return (self._left.value, self._right.value)
    @value.setter
    def value(self, v): self._left.value, self._right.value = v
    def _go(self, left, right, t, wait):
        self._left.on(left, t, False)
        self._right.on(right, t, wait)
    def forward(self, speed=1, t=None, wait=False): self._go(speed, speed, t, wait)
    def backward(self, speed=1, t=None, wait=False): self._go(-speed, -speed, t, wait)
    def left(self, speed=1, t=None, wait=False): self._go(-speed, speed, t, wait)
    def right(self, speed=1, t=None, wait=False): self._go(speed, -speed, t, wait)
    def stop(self):
        self._left.stop()
        self._right.stop()
    def close(self):
        self._left.close()
        self._right.close()
Rover = Robot
class Servo(PWMOutputDevice):
    _nothing = None
    def __init__(self, pin, initial_value=None, min_pulse_width=0.001, max_pulse_width=0.002, frame_width=0.02, duty_factor=65535):
        self._low = min_pulse_width / frame_width
        self._range = (max_pulse_width - min_pulse_width) / frame_width
        super().__init__(pin, freq=int(1 / frame_width), duty_factor=duty_factor, initial_value=None)
        self._value = None
        self._write(initial_value)
    def _write(self, v):
        if v is not None and not 0 <= v <= 1: raise ValueError('value must be between 0 and 1')
        self._value = v
        self._pwm.duty_u16(0 if v is None else int(self._duty_factor * (self._low + v * self._range)))
    @property
    def is_active(self): return self._value is not None
    def min(self): self.value = 0
    def mid(self): self.value = 0.5
    def max(self): self.value = 1
    def off(self): self.value = None
    def close(self):
        self.off()
        PWMOutputDevice._used.pop(self._channel, None)
        self._pwm.deinit()
class Stepper(PinsMixin):
    _WAVE = (8, 4, 2, 1)
    _FULL = (12, 6, 3, 9)
    _HALF = (8, 12, 4, 6, 2, 3, 1, 9)
    def __init__(self, pins, step_sequence='full', step_delay=0.002, steps_per_rotation=2048):
        if len(pins) != 4: raise ValueError('4 pins are required')
        self._pin_nums = tuple(pins)
        self._pins = [Pin(p, Pin.OUT, value=0) for p in pins]
        if step_sequence not in ('wave', 'full', 'half'): raise ValueError("step_sequence must be 'wave', 'full' or 'half'")
        self._patterns = {'wave': self._WAVE, 'full': self._FULL, 'half': self._HALF}[step_sequence]
        self.step_delay = step_delay
        self.steps_per_rotation = steps_per_rotation
        self.step_count = 0
        self._at = 0
        self._timer = None
    def _way(self, d):
        if isinstance(d, str):
            if d.lower() in ('cw', 'clockwise'): return 1
            if d.lower() in ('ccw', 'counter-clockwise'): return -1
            raise ValueError("direction must be 'cw' or 'ccw'")
        return 1 if d > 0 else -1
    def _one(self, way):
        self._at = (self._at + way) % len(self._patterns)
        shape = self._patterns[self._at]
        for i in range(4): self._pins[i].value(shape >> (3 - i) & 1)
        self.step_count += way
    def _halt(self):
        if self._timer: self._timer.deinit()
        self._timer = None
    def step(self, steps, direction=1):
        if steps < 0: raise ValueError('steps must be positive')
        self._halt()
        way = self._way(direction)
        for i in range(int(steps)):
            self._one(way)
            sleep(self.step_delay)
    def turn(self, angle, direction): self.step(round(angle / 360 * self.steps_per_rotation), direction)
    def rotate(self, rotations, direction): self.step(round(rotations * self.steps_per_rotation), direction)
    def step_to(self, steps, direction):
        if self._way(direction) > 0: steps -= self.step_count
        self.step(abs(steps), direction)
    def turn_to(self, angle, direction):
        here = self.step_count % self.steps_per_rotation
        there = round(angle % 360 / 360 * self.steps_per_rotation)
        self.step((there - here if self._way(direction) > 0 else here - there) % self.steps_per_rotation, direction)
    def set_speed(self, rpm):
        if rpm <= 0: raise ValueError('rpm must be positive')
        self.step_delay = 60 / (rpm * self.steps_per_rotation)
    def run_continuous(self, seconds=None, direction=1):
        way = self._way(direction)
        if seconds is not None: return self.step(seconds / self.step_delay, way)
        self._halt()
        self._timer = Timer(freq=1 / self.step_delay, mode=Timer.PERIODIC, callback=lambda t: self._one(way))
    @property
    def angle(self): return self.step_count % self.steps_per_rotation * 360 / self.steps_per_rotation
    def reset_position(self): self.step_count = 0
    def off(self):
        self._halt()
        for p in self._pins: p.value(0)
    close = off
class InputDevice:
    @property
    def is_active(self): return bool(self.value)
class DigitalInputDevice(InputDevice, PinMixin):
    def __init__(self, pin, pull_up=False, active_state=None, bounce_time=None):
        self._pin_num = pin
        self._pin = Pin(pin, Pin.IN, Pin.PULL_UP if pull_up else Pin.PULL_DOWN)
        self.active_state = (not pull_up) if active_state is None else bool(active_state)
        self._bounce = (bounce_time or 0) * 1000
        self._since = ticks_ms() - 100000
        self._was = self.value
        self.when_activated = None
        self.when_deactivated = None
        self._pin.irq(self._changed, Pin.IRQ_RISING | Pin.IRQ_FALLING)
    @property
    def value(self): return bool(self._pin.value()) == self.active_state
    @property
    def is_inactive(self): return not self.is_active
    def _changed(self, p):
        now = ticks_ms()
        v = self.value
        if v == self._was or ticks_diff(now, self._since) < self._bounce: return
        self._since = now
        self._was = v
        fn = self.when_activated if v else self.when_deactivated
        if fn: fn()
    def close(self): self._pin.irq(None)
class Switch(DigitalInputDevice):
    def __init__(self, pin, pull_up=True, bounce_time=0.02): super().__init__(pin=pin, pull_up=pull_up, bounce_time=bounce_time)
Switch.is_closed = Switch.is_active
Switch.is_open = Switch.is_inactive
class Button(Switch): pass
Button.is_pressed = Button.is_active
Button.is_released = Button.is_inactive
class MotionSensor(DigitalInputDevice):
    def __init__(self, pin, pull_up=False, bounce_time=1.0): super().__init__(pin=pin, pull_up=pull_up, bounce_time=bounce_time)
MotionSensor.motion_detected = MotionSensor.is_active
MotionSensor.motion_not_detected = MotionSensor.is_inactive
class TouchSensor(Button):
    def __init__(self, pin, pull_up=False, bounce_time=0.02): super().__init__(pin=pin, pull_up=pull_up, bounce_time=bounce_time)
TouchSensor.is_touched = TouchSensor.is_active
TouchSensor.is_not_touched = TouchSensor.is_inactive
# the same callback under the name that suits the part
def _also(cls, on, off):
    def on_set(self, fn): self.when_activated = fn
    def off_set(self, fn): self.when_deactivated = fn
    setattr(cls, on, property(lambda self: self.when_activated, on_set))
    setattr(cls, off, property(lambda self: self.when_deactivated, off_set))
_also(Switch, 'when_closed', 'when_opened')
_also(Button, 'when_pressed', 'when_released')
_also(MotionSensor, 'when_motion', 'when_no_motion')
_also(TouchSensor, 'when_touch_starts', 'when_touch_ends')
class AnalogInputDevice(InputDevice, PinMixin):
    def __init__(self, pin, active_state=True, threshold=0.5):
        self._pin_num = pin
        self._adc = ADC(pin)
        self.active_state = active_state
        self.threshold = threshold
    @property
    def value(self):
        v = self._adc.read_u16() / 65535
        return v if self.active_state else 1 - v
    @property
    def voltage(self): return self.value * 3.3
    @property
    def is_active(self): return self.value > self.threshold
    def close(self): pass
class Potentiometer(AnalogInputDevice): pass
Pot = Potentiometer
class TemperatureSensor(AnalogInputDevice):
    def __init__(self, pin, active_state=True, threshold=0.5, conversion=None):
        self.conversion = conversion
        super().__init__(pin, active_state, threshold)
    @property
    def temp(self): return None if self.conversion is None else self.conversion(self.voltage)
TempSensor = Thermistor = TemperatureSensor
pico_temp_sensor = TemperatureSensor(4, True, 0.5, lambda volts: 27 - (volts - 0.706) / 0.001721)
class DistanceSensor(PinsMixin):
    def __init__(self, echo, trigger, max_distance=1):
        self._pin_nums = (echo, trigger)
        self._echo = Pin(echo, Pin.IN, Pin.PULL_DOWN)
        self._trigger = Pin(trigger, Pin.OUT, value=0)
        self._max = max_distance
        self._last = None
    @property
    def max_distance(self): return self._max
    @property
    def value(self):
        # it needs a moment between two measurements
        if self._last is not None:
            left = 60 - ticks_diff(ticks_ms(), self._last)
            if left > 0: sleep(left / 1000)
        self._trigger.on()
        sleep_us(10)
        self._trigger.off()
        us = time_pulse_us(self._echo, 1, max(30000, int(self._max * 2 / 343 * 1000000)))
        self._last = ticks_ms()
        return None if us < 0 else min(1.0, us * 343 / 2000000 / self._max)
    @property
    def distance(self):
        v = self.value
        return None if v is None else v * self._max
    def close(self): pass
def pinout(output=True):
    left = ('GP0', 'GP1', 'GND', 'GP2', 'GP3', 'GP4', 'GP5', 'GND', 'GP6', 'GP7', 'GP8', 'GP9', 'GND', 'GP10', 'GP11', 'GP12', 'GP13', 'GND', 'GP14', 'GP15')
    right = ('VBUS', 'VSYS', 'GND', '3V3_EN', '3V3(OUT)', 'ADC_VREF', 'GP28 ADC2', 'GND AGND', 'GP27 ADC1', 'GP26 ADC0', 'RUN', 'GP22', 'GND', 'GP21', 'GP20', 'GP19', 'GP18', 'GND', 'GP17', 'GP16')
    text = '        ---usb---\\n'
    for i in range(20): text += '{:<5}{:<3}|o     o| {:<4}{}\\n'.format(left[i], i + 1, -(i + 1), right[i])
    text += '        ---------'
    if output: print(text)
    return text
`;
