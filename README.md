# Art Spectrum

Turn a photo of your art into a sculpture you can 3D print in parts.

![A mountain, a sun, a lake and a red house as puffy blobs with sunken lace, standing on a black oval base.](site/preview.png)

**Use it here: [art-spectrum.pages.dev](https://art-spectrum.pages.dev)**

Each color in the photo becomes a soft, rounded blob in the place where that color sits in the art. A small light sensor reads the real paint. Its reading picks the filament for that blob and draws the lace that is sunk into it. You print one filament at a time and pin the parts together.

It's a high school art project. Everything you need to make one is in here.

## Make one

You can go through all five steps without a sensor. The page then guesses the readings from your photo and marks them as guesses.

1. **Photo.** Open a photo of a painting, a drawing or a clay piece and crop it to the art.
2. **Colors.** Tap each main color once. If part of a color was missed, pick that color and tap the missed part. Tap the table or wall to leave it out.
3. **Filament.** Touch the sensor to white paper, black paper, and then three places on each color. The page shows the closest roll, and you can choose another. You can also read a new roll of your own and the page will remember it.
4. **Shape.** Choose puffy blobs or soft hills, look at it from all sides, and change the size, the roundness and the lace.
5. **Print.** Download one 3MF file for each filament, every part as an STL, and a parts list with the order to put it together.

The photo and the readings stay in your browser. Use Save project to keep a copy or move it to another computer.

Talking to the sensor takes Chrome or Edge on a computer. The rest works in any current browser, phones included.

## The two sculptures

**Puffy blobs** stand up. Each blob is two halves, front and back, pinned to a thin black plate that slides into a base. This one is the easiest to recognize.

**Soft hills** lie down. The picture becomes a floor plan, low in front and tall in back, with every part standing in a shallow tray.

Nothing needs supports or a filament change in the middle of a print. Each part has a number underneath, and the plate or tray has the same number where that part goes.

Slicer times for my first piece, a clay landscape in four filaments plus black. These come from OrcaSlicer with each printer's standard 0.2 mm settings.

| Print | Size | Plates | Snapmaker U1 | Prusa MK4 | Filament |
|---|---|---|---|---|---|
| Practice blob | 52 mm wide | 2 | 1 h 19 | 1 h 45 | 30 g |
| Puffy blobs, small, one color, fronts only | 100 mm wide | 1 | 2 h 25 | 3 h 04 | 62 g |
| Soft hills | 150 mm wide | 5 | 7 h 25 | 9 h 50 | 225 g |
| Puffy blobs | 170 mm wide | 5 | 9 h 40 | 12 h 03 | 264 g |

Print the practice blob first. It has two blob halves, pins, a plate and a base, so it shows whether pins fit on your printer. If they're too tight, raise "Room around pins" by 0.05 mm.

## Build the sensor

| Part | Notes |
|---|---|
| Raspberry Pi Pico W | A plain Pico works too |
| Waveshare AS7341 spectral color sensor | Reads eight bands from violet to deep red, and has two white LEDs of its own |
| 4 jumper wires and a USB data cable | |
| [Sensor foot](site/parts/sensor-foot.stl) and [lid](site/parts/sensor-foot-lid.stl) | Printed in black. [Sizes, for drawing it yourself](site/parts/sensor-foot.md) |

| Sensor | Pico |
|---|---|
| VCC, red | pin 36, 3V3(OUT) |
| GND, black | pin 38, GND |
| SDA, blue | pin 6, GP4 |
| SCL, yellow | pin 7, GP5 |

Wire it with the USB cable unplugged, and never put the red wire on pin 39 or 40, which carry 5 volts. Install [CircuitPython 10](https://circuitpython.org/board/raspberry_pi_pico_w/) on the Pico, then press "Copy the program to the Pico" at the bottom of the page. You can also drag everything in [`site/pico`](site/pico) onto the CIRCUITPY drive yourself.

## How a color becomes lace

Sand on a humming metal plate slides away from the parts that shake and settles in lines where the plate is still. These are Chladni figures, and every pitch has its own.

I gave each of the sensor's eight colors one figure, busy for violet and simple for deep red. A reading says how strong each color is, and that sets how loud its figure is. All eight are added up, and the lace cuts deepest between the lines, and the lines go where the sum is zero, so the same reading always draws the same lace. With three touches on a color, the lace shifts from the left reading to the right one across the blob. The math is in [`pattern.js`](site/js/pattern.js).

The round tops come from soap films. A film stretched over a hole and blown up from below has the same curve everywhere, and the page solves for that height over each blob's outline ([`balloon.js`](site/js/balloon.js)).

## What the sensor can and can't do

It reads the balance of light in a circle about a centimeter wide. It doesn't see gloss, texture or brush marks. The page takes the room's light out of every reading by measuring with the LEDs on and off. Step 3 has a test for that: read one spot with the lamp on, then with it off, and compare.

The list starts with 15 rolls I read with this sensor. Another sensor, or another batch of the same filament, will read a little differently.

## What hasn't been tried yet

- The sculptures have been sliced, but none has been printed yet.
- The page has been tested with the real Pico program and a pretend sensor chip. It hasn't read a real painting yet.
- The sensor foot fits on paper. It hasn't been printed.

## For people who code

The page is plain JavaScript with no build step. `npm start` serves it, `npm test` runs the checks, and `python -m unittest tests/test_pico.py` checks the Pico's program. [DECISIONS.md](DECISIONS.md) says why some things are the way they are.

The solid shapes are made with [Manifold](https://github.com/elalish/manifold). The Pico uses Adafruit's AS7341 library. The lettering is [Archivo](https://github.com/Omnibus-Type/Archivo).

[MIT license](LICENSE)
