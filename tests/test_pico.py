"""Runs site/pico/code.py on a computer with a pretend sensor.

    python -m unittest tests/test_pico.py
"""

import json
import sys
import types
import unittest
from pathlib import Path

CODE = Path(__file__).resolve().parents[1] / "site" / "pico" / "code.py"
BANDS = [120, 300, 260, 340, 420, 380, 330, 210]        # made-up counts at gain 1


class Done(Exception):
    pass


class Chip:
    """Counts follow the gain and the light. The first reading after a change
    still holds the old value, like the real one can."""
    unplugged = False
    room = 0.0
    glow = 1.0
    seen_ma = []

    def __init__(self, i2c):
        if Chip.unplugged:
            raise OSError("no device")
        self.gain, self.led, self.led_current, self.old = 8, False, 10, None

    @property
    def all_channels(self):
        if Chip.unplugged:
            raise OSError("no device")
        if self.led:
            Chip.seen_ma.append(self.led_current)
        level = (Chip.glow if self.led else 0) + Chip.room
        now = tuple(int(min(65535, b * level * 2 ** self.gain / 2)) for b in BANDS)
        last, self.old = self.old or now, now
        return last


def run(*lines):
    """Send lines to a fresh copy of the program and collect its replies."""
    waiting = list("".join(line + "\n" for line in lines))
    replies = []

    class Runtime:
        autoreload = True

        @property
        def serial_bytes_available(self):
            if not waiting:
                raise Done
            return min(7, len(waiting))         # lines arrive in pieces

    def module(name, **things):
        m = types.ModuleType(name)
        m.__dict__.update(things)
        return m

    class Stdin:
        @staticmethod
        def read(n):
            return "".join(waiting.pop(0) for _ in range(n))

    fakes = {
        "board": module("board", GP4=4, GP5=5),
        "busio": module("busio", I2C=lambda scl, sda: types.SimpleNamespace(deinit=lambda: None)),
        "supervisor": module("supervisor", runtime=Runtime()),
        "adafruit_as7341": module("adafruit_as7341", AS7341=Chip),
    }
    kept, stdin = {k: sys.modules.get(k) for k in fakes}, sys.stdin
    sys.modules.update(fakes)
    sys.stdin = Stdin
    try:
        exec(compile(CODE.read_text(encoding="utf-8"), "code.py", "exec"),
             {"__name__": "__main__", "print": replies.append})
    except Done:
        pass
    finally:
        sys.stdin = stdin
        for k, v in kept.items():
            sys.modules.pop(k) if v is None else sys.modules.update({k: v})
    assert all(r.startswith("AS ") for r in replies), replies
    return [json.loads(r[3:]) for r in replies]


HELLO = '{"id": 1, "cmd": "hello"}'
LIT = '{"id": 2, "cmd": "read", "light": true}'
DARK = '{"id": 3, "cmd": "read", "light": false}'


class Pico(unittest.TestCase):
    def setUp(self):
        Chip.unplugged, Chip.room, Chip.glow, Chip.seen_ma = False, 0.0, 1.0, []

    def test_says_hello(self):
        self.assertEqual(run(HELLO), [{"id": 1, "version": 1}])

    def test_reading_keeps_the_balance_of_the_bands(self):
        for glow in (0.02, 0.3, 1, 8, 60):
            Chip.glow = glow
            r = run(LIT)[0]
            self.assertFalse(r["full"])
            for got, want in zip(r["counts"], BANDS):
                self.assertAlmostEqual(got / r["gain"] / glow / want, 1, delta=0.03)

    def test_room_light_is_taken_out(self):
        clean = run(LIT)[0]
        Chip.room = 0.2
        lit = run(LIT)[0]
        for a, b in zip(clean["counts"], lit["counts"]):
            self.assertAlmostEqual(a / clean["gain"], b / lit["gain"], delta=2)
        self.assertGreater(lit["room"], 0.1)

    def test_a_glowing_thing_is_read_with_the_light_off(self):
        Chip.room = 0.5
        r = run(DARK)[0]
        self.assertEqual(Chip.seen_ma, [])
        self.assertAlmostEqual(r["counts"][4] / r["gain"], BANDS[4] / 2, delta=3)

    def test_flooded_sensor_says_so(self):
        Chip.glow = 2000
        self.assertTrue(run(LIT)[0]["full"])

    def test_leds_stay_at_ten_milliamps(self):
        run(LIT, LIT)
        self.assertEqual(set(Chip.seen_ma), {10})

    def test_unplugged_sensor_gives_a_plain_message(self):
        Chip.unplugged = True
        self.assertIn("four wires", run(HELLO)[0]["error"])

    def test_bad_lines_do_not_stop_it(self):
        replies = run("{nope", '[1]', '{"id": 9, "cmd": "dance"}', HELLO)
        self.assertEqual(len(replies), 4)
        self.assertTrue(all("error" in r for r in replies[:3]))
        self.assertEqual(replies[3]["version"], 1)


if __name__ == "__main__":
    unittest.main()
