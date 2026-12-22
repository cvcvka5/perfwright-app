// The beginners' library gpiozero, written in Python for the simulator.
// It has the names of the real one, after its documentation at gpiozero.readthedocs.io, but is a short version of our own.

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
