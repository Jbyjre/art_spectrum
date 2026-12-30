# Art Spectrum: reads an AS7341 light sensor for the Art Spectrum page.
#
# Raspberry Pi Pico W (or Pico) with CircuitPython 10.
#   sensor VCC -> pin 36, 3V3(OUT)     sensor SDA -> pin 6, GP4
#   sensor GND -> pin 38, GND          sensor SCL -> pin 7, GP5
#
# The page sends one line of JSON at a time and gets one line back that starts
# with "AS ". {"id": 1, "cmd": "hello"} says who is there. {"id": 2, "cmd":
# "read", "light": true} takes a reading with the sensor's own two LEDs on, and
# subtracts a reading with them off, so light leaking in doesn't count.

import json
import sys
import time

import board
import busio
import supervisor
from adafruit_as7341 import AS7341

VERSION = 1
LED_MA = 10             # for the two LEDs. Never set this above 20.
ATIME, ASTEP = 100, 999                         # 281 ms for each half of a reading
FULL = min(65535, (ATIME + 1) * (ASTEP + 1))    # where the sensor stops counting
GAINS = (0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512)
HIGH, LOW = 0.75, 0.15  # aim the brightest band between these shares of FULL
READS = 2               # averaged into one answer

supervisor.runtime.autoreload = False
sensor = None
gain = {True: 5, False: 7}      # places in GAINS, remembered for light on and off


def connect():
    global sensor
    if sensor:
        return
    i2c = None
    try:
        i2c = busio.I2C(board.GP5, board.GP4)
        found = AS7341(i2c)
    except (OSError, RuntimeError, ValueError) as problem:
        if i2c:
            i2c.deinit()
        raise RuntimeError("The sensor isn't answering. Check its four wires.") from problem
    found.atime, found.astep = ATIME, ASTEP
    found.led_current = LED_MA
    found.led = False
    sensor = found


def bands():
    # The first reading after a change of light or gain can still hold some of
    # the old light, so callers take one and drop it.
    return [float(v) for v in sensor.all_channels]


def light(on):
    if on:
        sensor.led_current = min(LED_MA, 20)
    sensor.led = on


def settle(on):
    """Pick a gain that fills the sensor well without flooding it."""
    light(on)
    while True:
        sensor.gain = gain[on]
        bands()
        top = max(bands()) / FULL
        if top > HIGH and gain[on] > 0:
            gain[on] -= 1 if top < 0.98 else min(3, gain[on])
        elif top < LOW and gain[on] < 10 and top * 2 < HIGH:
            gain[on] += 1
        else:
            return top


def average(count):
    rows = [bands() for _ in range(count)]
    mean = [sum(r[i] for r in rows) / count for i in range(8)]
    spread = max(max(r[i] for r in rows) - min(r[i] for r in rows) for i in range(8))
    return mean, spread


def read(on):
    top = settle(on)
    counts, spread = average(READS)
    if on:
        light(False)
        bands()
        dark, _ = average(1)
        room = max(dark) / max(max(counts), 1)
        counts = [a - b for a, b in zip(counts, dark)]
    else:
        room = 0
    return {
        "counts": [round(c, 1) for c in counts],
        "gain": GAINS[gain[on]],
        "full": top >= 0.98,                            # too bright even at the lowest gain
        "moved": spread > 60 and spread > 0.04 * max(max(counts), 1),
        "room": round(room, 3),                         # share of the reading that was room light
    }


def answer(line):
    global sensor
    reply = {}
    try:
        ask = json.loads(line)
        reply["id"] = ask.get("id")
        connect()
        if ask.get("cmd") == "hello":
            light(False)
            reply["version"] = VERSION
        elif ask.get("cmd") == "read":
            reply.update(read(bool(ask.get("light"))))
        else:
            reply["error"] = "This Pico doesn't know that command. Copy the newest code.py onto it."
    except OSError:
        sensor = None       # start over with the sensor on the next line
        reply["error"] = "The sensor stopped answering. Check its four wires, then try again."
    except (ValueError, AttributeError):
        reply["error"] = "That message was garbled. Try again."
    except RuntimeError as problem:
        reply["error"] = str(problem)
    print("AS " + json.dumps(reply))


line = ""
while True:
    waiting = supervisor.runtime.serial_bytes_available
    if waiting:
        for letter in sys.stdin.read(waiting):
            if letter in "\r\n":
                if line.strip():
                    answer(line.strip())
                line = ""
            elif len(line) < 500:
                line += letter
    else:
        time.sleep(0.01)
