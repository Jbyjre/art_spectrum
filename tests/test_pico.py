"""Runs site/pico/sensor.py on a computer against a pretend sensor chip that
behaves like the datasheet says (ams DS000504), register by register.

    python -m unittest tests/test_pico.py
"""

import json
import sys
import types
import unittest
from pathlib import Path

CODE = Path(__file__).resolve().parents[1] / "site" / "pico" / "sensor.py"
ART = [0.12, 0.35, 0.2, 0.45, 0.8, 0.9, 0.8, 0.35, 2.6, 0.01]     # light per ms at gain 1
ROOM = [0.05, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.6, 0.3]
ROUTES = [((1, 0), (16, 0)), ((5, 0), (12, 4)), ((0, 4), (15, 4)), ((5, 4), (13, 0)), ((6, 4), (9, 4)), ((4, 0), (14, 4)),
          ((7, 0), (10, 0)), ((3, 4), (14, 0)), ((8, 4), (17, 4)), ((19, 0), (19, 0))]


class Done(Exception):
    pass


class World:
    """Time in ms, the wires, and what is under the sensor."""

    def __init__(self, sda=4, scl=5, power=True, ground=True, art=1.0, room=0.2, pull=None):
        self.ms, self.sda, self.scl, self.wired, self.ground = 0.0, sda, scl, power, ground
        self.art, self.room, self.pull = art, room, pull
        self.fixed = None
        self.chip = Chip(self)

    @property
    def power(self):
        return self.wired or (self.fixed is not None and self.ms > self.fixed)

    @property
    def alive(self):
        return self.power and self.ground and (self.pull is None or self.ms < self.pull)


class Chip:
    def __init__(self, world):
        self.world, self.r, self.at = world, bytearray(256), 0
        self.r[0x92], self.r[0xCA], self.r[0xCB], self.r[0xAA], self.r[0xD6] = 0x24, 0xE7, 3, 9, 255
        self.ram, self.chain = bytearray(20), bytearray(20)
        self.began, self.valid, self.counts, self.flood, self.zeroed = None, False, [0] * 6, 0, False
        self.wrong, self.lit_ma = [], []

    @property
    def lit(self):
        return bool(self.r[0x74] & 0x80 and self.r[0x70] & 8)

    def exposure(self):
        return (self.r[0x81] + 1) * ((self.r[0xCA] | self.r[0xCB] << 8) + 1)

    def finish(self):
        long = self.exposure() * 0.00278
        if self.began is None or self.world.ms < self.began + long:
            return
        full, gain, out = min(65535, self.exposure()), 2 ** self.r[0xAA] / 2, [0.0] * 6
        for band, halves in enumerate(ROUTES):
            for register, shift in halves:
                counter = self.chain[register] >> shift & 7
                if counter:
                    out[counter - 1] += ((ART[band] * self.world.art if self.lit else 0) + ROOM[band] * self.world.room) * long * gain / 2
        self.flood = 0x80 if max(out) >= full else 0
        self.counts, self.valid, self.began = [int(min(full, v)) for v in out], True, self.world.ms

    def write(self, data):
        self.finish()
        self.at = data[0]
        for value in data[1:]:
            self.put(self.at, value)
            self.at += 1

    def put(self, a, value):
        bank, busy = self.r[0xA9] & 0x10, self.r[0x80] & 2
        if a < 20:
            if bank:
                self.wrong.append("routing in the wrong bank")
            self.ram[a] = value
        elif a < 0x75 and not bank:
            self.wrong.append("0x%x needs the bank bit" % a)
        elif a == 0x80:
            if value & 0x10:
                if busy or value & 2:
                    self.wrong.append("rerouted while measuring")
                self.chain = bytearray(self.ram)
            if value & 2 and not busy:
                self.began, self.valid = self.world.ms + (15 if self.r[0xD6] else 0), False
                if not self.r[0xD6] and not self.zeroed:
                    self.wrong.append("never set to zero")
            if not value & 2:
                self.began = None
            self.r[a] = value & 0xEF
        else:
            if busy:
                self.wrong.append("changed 0x%x while measuring" % a)
            if a == 0xFA and value & 4:
                self.zeroed, value = True, 0
            self.r[a] = value
            if a == 0x74 and self.lit:
                self.lit_ma.append((value & 127) * 2 + 4)

    def read(self, a):
        self.finish()
        if a == 0xA3:
            return 0x40 if self.valid else 0
        if a == 0x94:
            self.valid = False
            return self.flood | self.r[0xAA]
        if 0x95 <= a <= 0xA0:
            return self.counts[(a - 0x95) // 2] >> (8 * ((a - 0x95) % 2)) & 255
        return self.r[a]


def run(lines, world=None, after=0):
    """Send lines to a fresh copy of the program. Returns answers and readings.
    A number among the lines waits that many ms before the next one."""
    world, said, queue = world or World(), [], list(lines)

    class Wires:
        def __init__(self, scl, sda, frequency=100000):
            self.ok = (sda, scl) == (world.sda, world.scl)
            if not world.power:
                raise RuntimeError("No pull up found on SDA or SCL; check your wiring")

        def try_lock(self):
            return True

        def deinit(self):
            pass

        def check(self, address, size):
            world.ms += 0.1 + 0.025 * size
            if not (self.ok and address == 0x39 and world.alive):
                raise OSError(19, "No such device")

        def writeto(self, address, data):
            self.check(address, len(data))
            world.chip.write(data)

        def writeto_then_readfrom(self, address, out, into):
            self.check(address, len(into) + 2)
            for i in range(len(into)):
                into[i] = world.chip.read(out[0] + i)

    class Input:
        def __init__(self, pin):
            self.pin = pin

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def switch_to_input(self, pull):
            self.value = world.power and self.pin in (world.sda, world.scl)

    class Runtime:
        wait = 0

        @property
        def serial_bytes_available(self):
            while queue and isinstance(queue[0], (int, float)):
                Runtime.wait = max(world.ms, Runtime.wait) + queue.pop(0)
            if world.ms < Runtime.wait:
                return 0
            if not queue:
                if world.ms > Runtime.wait + after:
                    raise Done
                return 0
            return len(queue[0]) + 1

    class Keys:
        def read(self, _):
            return queue.pop(0) + "\n"

    def sleep(seconds):
        world.ms += 1000 * seconds

    clock = types.ModuleType("time")
    clock.sleep, clock.monotonic_ns = sleep, lambda: int(world.ms * 1e6)
    fake = {"time": clock, "supervisor": types.SimpleNamespace(runtime=Runtime()),
            "board": types.SimpleNamespace(board_id="raspberry_pi_pico_w", **{"GP%d" % n: n for n in range(29)}),
            "busio": types.SimpleNamespace(I2C=lambda scl, sda, **k: Wires(scl, sda)), "bitbangio": types.SimpleNamespace(I2C=lambda scl, sda, **k: Wires(scl, sda)),
            "digitalio": types.SimpleNamespace(DigitalInOut=Input, Pull=types.SimpleNamespace(DOWN=0))}
    before, keys = {name: sys.modules.get(name) for name in fake}, sys.stdin
    sys.modules.update(fake)
    sys.stdin = Keys()
    try:
        exec(compile(CODE.read_text(), "sensor.py", "exec"), {"__name__": "__main__", "print": lambda *a: said.append(" ".join(str(v) for v in a))})
    except Done:
        pass
    finally:
        sys.stdin = keys
        for name, module in before.items():
            sys.modules.pop(name) if module is None else sys.modules.update({name: module})
    answers = [json.loads(line[3:]) for line in said if line.startswith("AS ")]
    return answers[1:], [[int(v) for v in line.split()[1:]] for line in said if line.startswith("S ")], world


def ask(cmd, **more):
    return json.dumps({"id": 1, "cmd": cmd, **more})


class Reading(unittest.TestCase):
    def test_hello_says_who_and_where(self):
        (hello,), _, world = run([ask("hello")])
        self.assertEqual((hello["pins"], hello["version"], hello["board"]), ([4, 5], 3, "raspberry_pi_pico_w"))
        self.assertGreater(hello["glow"], 100)
        self.assertFalse(world.chip.lit)

    def test_a_careful_reading_has_the_right_bands_and_no_room_light(self):
        for art, room in ((1, 0.2), (0.05, 0.5), (12, 0), (1, 3)):
            (reply,), _, world = run([ask("read")], World(art=art, room=room))
            self.assertFalse(reply["full"] or reply["moved"], reply)
            scale = reply["counts"][5] / ART[5]
            for got, true in zip(reply["counts"], ART):
                self.assertAlmostEqual(got / scale / true, 1, delta=0.06, msg=str(reply))
            self.assertEqual(world.chip.wrong, [])
            self.assertLess(world.ms, 700)

    def test_the_stream_is_fast_numbered_and_steady(self):
        _, stream, world = run([ask("go"), 2000, ask("stop")])
        self.assertEqual([s[0] for s in stream], list(range(len(stream))))
        self.assertGreater(len(stream) / 2, 75)
        self.assertEqual([s[2] for s in stream[:4]], [0, 1, 0, 1])
        self.assertEqual([s[4] for s in stream[:9]], [1, 1, 1, 1, 1, 1, 1, 1, 0])
        self.assertEqual({s[2] for s in stream if not s[4]}, {0, 1}, "the room is measured in all eight bands")
        self.assertEqual(len({s[3] for s in stream[30:]}), 1, "the gain holds still")
        lit = [s[9] for s in stream[40:] if s[4]]
        self.assertLess(max(lit) - min(lit), 0.02 * max(lit))
        self.assertEqual(world.chip.wrong, [])
        self.assertFalse(world.chip.lit, "the lights go off at the end")

    def test_the_gain_catches_up_from_air_to_white_paper(self):
        _, stream, _ = run([ask("go"), 800, ask("stop")], World(art=14))
        self.assertFalse(any(s[11] for s in stream[8:]), "no longer too bright after a tenth of a second")
        self.assertGreater(stream[-1][9], 100)

    def test_a_careful_reading_in_between_does_not_change_the_stream(self):
        _, stream, _ = run([ask("go"), 500, ask("read"), 500, ask("stop")])
        lit = [s[9] for s in stream[20:] if s[4] and s[3] == stream[-1][3]]
        self.assertLess(max(lit) - min(lit), 0.05 * max(lit))

    def test_the_leds_stay_at_10_ma(self):
        _, _, world = run([ask("hello"), ask("read"), ask("go"), 300, ask("stop")])
        self.assertEqual(set(world.chip.lit_ma), {10})

    def test_it_stops_when_the_page_goes_quiet_but_not_while_it_checks_in(self):
        _, quiet, world = run([ask("go")], after=12000)
        self.assertLess(quiet[-1][1], 9200)
        self.assertFalse(world.chip.lit)
        _, checked, _ = run([ask("go"), 5000, ask("on"), 5000, ask("on")], after=1000)
        self.assertGreater(checked[-1][1], 10500)


class Wires(unittest.TestCase):
    def test_swapped_or_moved_wires_still_work(self):
        for sda, scl in ((5, 4), (3, 4), (6, 5), (0, 1), (20, 21)):
            (hello, reply), _, _ = run([ask("hello"), ask("read")], World(sda=sda, scl=scl))
            self.assertEqual(hello["pins"], [sda, scl])
            self.assertGreater(reply["clear"], 100)

    def test_each_loose_wire_has_its_own_answer(self):
        for wires, trouble in (({"power": False}, "dark"), ({"ground": False}, "silent"), ({"scl": 99}, "one"), ({"sda": 99}, "one")):
            (hello,), _, _ = run([ask("hello")], World(**wires))
            self.assertEqual(hello["trouble"], trouble, wires)

    def test_a_wire_pulled_during_a_slide_is_reported_and_forgiven(self):
        world = World(pull=500)
        answers, stream, _ = run([ask("go"), 3000], world)
        self.assertTrue(stream and {"lost", "silent"} & {a.get("trouble") for a in answers}, answers)

    def test_it_starts_by_itself_once_a_loose_wire_is_pushed_in(self):
        world = World(power=False)
        world.fixed = 3000
        answers, stream, _ = run([ask("go"), 5000, ask("on")], world, after=1000)
        self.assertEqual(answers[0]["trouble"], "dark")
        self.assertGreater(len(stream), 100)

    def test_garbled_and_unknown_messages_get_an_answer(self):
        answers, _, _ = run(['{"id": 1, "cmd', "[]", ask("dance"), ask("hello")])
        self.assertEqual([a.get("trouble") for a in answers], ["garbled", "garbled", "unknown", None])


if __name__ == "__main__":
    unittest.main()
