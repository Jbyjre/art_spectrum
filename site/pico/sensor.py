# Art Spectrum: reads an AS7341 light sensor for the Art Spectrum page.
#
# Nothing to install. The page sends this file into the Pico's memory each time
# it connects, over the same USB cable, and it is gone when the Pico is unplugged.
# It runs on CircuitPython and on MicroPython.
#
#   sensor VCC -> pin 36, 3V3(OUT)     sensor SDA -> pin 6, GP4
#   sensor GND -> pin 38, GND          sensor SCL -> pin 7, GP5
#
# The page sends lines of JSON. Answers start with "AS ". While it is sliding,
# readings come on their own, one line each, starting with "S ":
#   number, ms, half, gain step, LEDs on, six counts, too bright
# Half 0 is violet, indigo, blue, teal. Half 1 is green, yellow, orange, red.
# Both end with the clear channel, which sees all light, and near infrared.

import json
import sys
import time

VERSION = 3
LED_MA = 10                     # for the two LEDs together. Never above 20.
ADDRESS = 0x39
ENABLE, STATUS, DATA, BANK, GAIN, SMUX, CONTROL = 0x80, 0xA3, 0x94, 0xA9, 0xAA, 0xAF, 0xFA
HALVES = (                      # which light goes to which counter, from ams
    bytes((0x30, 0x01, 0, 0, 0, 0x42, 0, 0, 0x50, 0, 0, 0, 0x20, 0x04, 0, 0x30, 0x01, 0x50, 0, 0x06)),
    bytes((0, 0, 0, 0x40, 0x02, 0, 0x10, 0x03, 0x50, 0x10, 0x03, 0, 0, 0, 0x24, 0, 0, 0x50, 0, 0x06)),
)
FLICKER = bytes([0] * 19 + [0x60])
STEP_US = 2.78                  # the sensor's smallest slice of time
CAREFUL = (29, 599)             # 50 ms, a whole number of blinks for any mains lamp
PINS = tuple(range(23)) + (26, 27, 28)

try:
    import board
    import busio
    import bitbangio
    import digitalio
    import supervisor
    CIRCUIT = True

    def now():
        return time.monotonic_ns() // 1000

    def pin(number):
        return getattr(board, "GP%d" % number)

    def pulled_up(number):
        with digitalio.DigitalInOut(pin(number)) as one:
            one.switch_to_input(pull=digitalio.Pull.DOWN)
            time.sleep(0.001)
            return one.value

    def typed():
        waiting = supervisor.runtime.serial_bytes_available
        return sys.stdin.read(waiting) if waiting else ""
except ImportError:
    import machine
    import select
    CIRCUIT = False
    poll = select.poll()
    poll.register(sys.stdin, select.POLLIN)

    def now():
        return time.time_ns() // 1000

    def pulled_up(number):
        one = machine.Pin(number, machine.Pin.IN, machine.Pin.PULL_DOWN)
        time.sleep(0.001)
        return bool(one.value())

    def typed():
        return sys.stdin.read(1) if poll.poll(0) else ""


class Bus:
    """The two signal wires, on the usual pins or on any others."""

    def __init__(self, sda, scl, usual):
        self.pins = [sda, scl]
        if CIRCUIT:
            make = busio.I2C if usual else bitbangio.I2C
            self.i2c = make(pin(scl), pin(sda), frequency=400000)
            self.i2c.try_lock()
        else:
            pins = {"sda": machine.Pin(sda), "scl": machine.Pin(scl), "freq": 400000}
            self.i2c = machine.I2C(0, **pins) if usual else machine.SoftI2C(**pins)

    def write(self, *values):
        self.i2c.writeto(ADDRESS, bytes(values))

    def read(self, register, count=1):
        got = bytearray(count)
        if CIRCUIT:
            self.i2c.writeto_then_readfrom(ADDRESS, bytes((register,)), got)
        else:
            self.i2c.readfrom_mem_into(ADDRESS, register, got)
        return got

    def close(self):
        if CIRCUIT:
            self.i2c.deinit()


class Trouble(Exception):
    pass


def look(sda, scl, usual):
    """The sensor on these two pins, or None."""
    bus = None
    try:
        bus = Bus(sda, scl, usual)
        if bus.read(0x92)[0] >> 2 == 9:
            return bus
    except (OSError, RuntimeError, ValueError):
        pass
    if bus:
        bus.close()
    return None


def find():
    """Find the sensor, or raise Trouble with what the wires look like."""
    live = [p for p in PINS if pulled_up(p)]
    if 4 in live and 5 in live:
        bus = look(4, 5, True)
        if bus:
            return bus
    # The sensor's board holds its signal wires high, so they give themselves
    # away wherever they are plugged in.
    for a in live[:6]:
        for b in live[:6]:
            if a != b:
                bus = look(a, b, False)
                if bus:
                    return bus
    raise Trouble("silent" if len(live) > 1 else "one" if live else "dark", live)


class Sensor:
    def __init__(self, bus):
        self.bus = bus
        self.half = None
        self.lit = None
        self.gain = 7
        self.time = None
        self.wait = 0
        self.zeroed = 0
        bus.write(ENABLE, 1)
        time.sleep(0.005)
        bus.write(BANK, 0)
        # Setting itself to zero takes the sensor 15 ms. By default it does that
        # before every start, which is far too slow for sliding, so ask for it.
        bus.write(0xD6, 0)
        bus.write(SMUX, 0x10)
        bus.write(BANK, 0x10)
        bus.write(0x70, 0x08)   # the LEDs belong to the sensor
        bus.write(BANK, 0)
        self.lights(False)
        self.expose(0, 2996)
        self.zero()

    def expose(self, atime, astep):
        if self.time == (atime, astep):
            return
        self.bus.write(ENABLE, 1)
        self.bus.write(0x81, atime)
        self.bus.write(0xCA, astep & 255, astep >> 8)
        self.time = (atime, astep)
        self.full = min(65535, (atime + 1) * (astep + 1))
        self.wait = int((atime + 1) * (astep + 1) * STEP_US)

    def zero(self):
        self.bus.write(ENABLE, 1)
        self.bus.write(CONTROL, 4)
        time.sleep(0.016)
        until = now() + 60000
        while self.bus.read(CONTROL)[0] & 4 and now() < until:
            pass
        self.zeroed = now()

    def lights(self, on):
        if on != self.lit:
            self.bus.write(BANK, 0x10)
            self.bus.write(0x74, (0x80 if on else 0) | (min(LED_MA, 20) - 4) // 2)
            self.bus.write(BANK, 0)
            self.lit = on

    def route(self, half, table):
        if half != self.half:
            self.half = None
            self.bus.write(0, *table)
            self.bus.write(ENABLE, 0x11)
            until = now() + 20000
            while self.bus.read(ENABLE)[0] & 0x10:
                if now() > until:
                    raise OSError("The sensor got stuck.")
            self.half = half

    def start(self, half, lit):
        self.bus.write(ENABLE, 1)
        self.lights(lit)
        self.route(half, HALVES[half])
        self.bus.write(GAIN, self.gain)
        self.began = now()
        self.bus.write(ENABLE, 3)

    def finish(self):
        """Wait for the counts: four bands, clear, near infrared, and too bright."""
        left = self.began + self.wait - now()
        if left > 0:
            time.sleep(left / 1000000)
        until = now() + 80000
        while not self.bus.read(STATUS)[0] & 0x40:
            if now() > until:
                raise OSError("The sensor stopped measuring.")
        raw = self.bus.read(DATA, 13)
        counts = [raw[i] | raw[i + 1] << 8 for i in range(1, 13, 2)]
        return counts, bool(raw[0] & 0x80) or max(counts) >= self.full

    def take(self, half, lit):
        self.start(half, lit)
        return self.finish()

    def aim(self, counts, flooded):
        """Move the gain only when the counts are about to run out of room."""
        top, was = max(counts) / self.full, self.gain
        if flooded:
            self.gain = max(0, was - 3)
        elif top > 0.92:
            self.gain = max(0, was - 1)
        elif top < 0.04:
            while self.gain < min(10, was + 3) and top < 0.2:
                self.gain += 1
                top *= 2
        return self.gain != was

    def careful(self, lit):
        """One unhurried reading of all eight bands, with the room's light taken out."""
        self.zero()
        self.expose(0, 2996)
        for _ in range(8):
            if not self.aim(*self.take(0, lit)):
                break
        for _ in range(4):
            if not self.aim(*self.take(1, lit)):
                break
        self.expose(*CAREFUL)
        low, a = self.take(0, lit)
        while (a or max(low) > 0.95 * self.full) and self.gain > 0:
            self.gain -= 1
            low, a = self.take(0, lit)
        high, b = self.take(1, lit)
        again, c = self.take(0, lit)
        counts = [(x + y) / 2 for x, y in zip(low[:4], again)] + high[:4]
        clear, nir = (low[4] + again[4]) / 2, (low[5] + again[5]) / 2
        moved = abs(low[4] - again[4]) > 20 + 0.03 * max(low[4], 1)
        room = 0
        if lit:
            dark, _ = self.take(1, False)
            first, _ = self.take(0, False)
            dark = first[:4] + dark
            room = min(1, dark[8] / max(clear, 1))
            counts = [max(0, x - y) for x, y in zip(counts, dark)]
            clear, nir = max(0, clear - dark[8]), max(0, nir - dark[9])
        return {"counts": [round(v, 1) for v in counts], "clear": round(clear, 1), "nir": round(nir, 1),
                "gain": self.gain, "full": a or b or c, "moved": moved, "room": round(room, 3)}

    def blinks(self):
        """100 or 120 if the room's lamp flickers that fast, or 0."""
        self.bus.write(ENABLE, 1)
        self.lights(False)
        self.route("blinks", FLICKER)
        self.bus.write(ENABLE, 0x41)
        time.sleep(0.5)
        seen = self.bus.read(0xDB)[0]
        self.bus.write(0xDB, 0x3C)
        self.bus.write(ENABLE, 1)
        return 100 if seen & 0x25 == 0x25 else 120 if seen & 0x2A == 0x2A else 0


DARK_EVERY = 9          # one reading in nine has the LEDs off, to measure the room. An odd
                        # number, so both halves of the bands get their turn
QUIET = 9000000         # stop and turn the lights off when the page says nothing for 9 s
sensor = None
sliding = False
number = 0
origin = 0
pace = 2996             # how long a reading takes, in steps of 2.78 us


def connect():
    global sensor
    if not sensor:
        sensor = Sensor(find())
    return sensor


def who():
    name = sys.implementation
    return {"version": VERSION, "python": "%s %s" % (name.name, ".".join(str(v) for v in tuple(name.version)[:3])),
            "board": getattr(board, "board_id", "") if CIRCUIT else getattr(name, "_machine", "")}


def glow():
    """How much of the LEDs' light comes back right now, at a high gain."""
    sensor.gain = 9
    lit, flooded = sensor.take(0, True)
    dark, blind = sensor.take(0, False)
    return sensor.full if flooded or blind else lit[4] - dark[4]


def rest():
    global sliding
    sliding = False
    if sensor:
        sensor.bus.write(ENABLE, 1)
        sensor.lights(False)


def answer(line):
    global sliding, number, origin, pace, sensor
    reply = {}
    try:
        ask = json.loads(line)
        reply["id"] = ask.get("id")
        what = ask.get("cmd")
        if what == "hello":
            reply.update(who())
            connect()
            reply["pins"] = sensor.bus.pins
            reply["glow"] = glow()
            sensor.lights(False)
        elif what == "read":
            reply.update(connect().careful(bool(ask.get("light", True))))
            if not sliding:
                sensor.lights(False)
        elif what == "blinks":
            reply["blinks"] = connect().blinks()
        elif what == "go":
            pace = 3596 if ask.get("blinks") == 100 else 2996
            number = 0
            origin = now()
            sliding = True          # even without a sensor, so it starts once the wires are right
            connect()
        elif what == "stop":
            rest()
        elif what == "on":
            return                  # the page is still there
        else:
            reply["trouble"] = "unknown"
    except Trouble as problem:
        reply["trouble"], reply["live"] = problem.args
    except OSError:
        sensor = None
        reply["trouble"] = "lost"
    except (ValueError, AttributeError, TypeError):
        reply["trouble"] = "garbled"
    print("AS " + json.dumps(reply))


def slide():
    """One reading of the stream. It is printed while the next one is being taken."""
    global number, sensor
    try:
        connect().expose(0, pace)
        if now() - sensor.zeroed > 5000000:
            sensor.zero()
        half, lit = number & 1, number % DARK_EVERY != DARK_EVERY - 1
        gain = sensor.gain
        sensor.start(half, lit)
        at = (sensor.began - origin) // 1000
        counts, flooded = sensor.finish()
        if lit:
            sensor.aim(counts, flooded)
        print(" ".join(str(v) for v in ["S", number, at, half, gain, int(lit)] + counts + [int(flooded)]))
        number += 1
    except Trouble as problem:
        print("AS " + json.dumps({"trouble": problem.args[0], "live": problem.args[1]}))
        time.sleep(0.5)
    except OSError:
        sensor = None
        print("AS " + json.dumps({"trouble": "lost"}))
        time.sleep(0.2)


line = ""
heard = now()
print("AS " + json.dumps(who()))
try:
    while True:
        for letter in typed():
            heard = now()
            if letter in "\r\n":
                if line.strip():
                    answer(line.strip())
                line = ""
            elif len(line) < 300:
                line += letter
        if sliding and now() - heard > QUIET:
            rest()
        if sliding:
            slide()
        else:
            time.sleep(0.004)
finally:
    if sensor:
        try:
            sensor.lights(False)
        except OSError:
            pass
