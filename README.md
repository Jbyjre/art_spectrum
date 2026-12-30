# Art Spectrum

Read the colors in a piece of art with a light sensor, read a photo of it on a phone, and 3D print both readings side by side.

![A sheet of sixteen stamps with raised patterns. The left half comes from real colors, the right half from the same colors on a phone.](docs/preview.png)

A phone screen makes every color out of red, green and blue light. Paint and plastic don't. An eight-color light sensor can pick up that difference even where your eyes can't, so I turned its numbers into patterns you can hold. Each spot on the art gets one pattern, and the same spot in the photo gets another.

It's a high school art project, and everything needed to make your own is here.

## Try it

The whole thing is one web page in the [`docs`](docs) folder. You can use it without a sensor: open a photo of something you made, and it guesses the readings so you can see your patterns and print them. The page says so whenever numbers are guessed.

To read real art you need Chrome or Edge on a computer, because the page talks to the sensor over USB.

1. **Art.** Open a photo of your piece and drag numbers onto four or eight colors.
2. **Scan.** Follow the page: white paper, black paper, twice around the art, then the photo on your phone. Eight spots take 81 touches, four take 45.
3. **Result.** See how far the photo was from the art on each spot, next to how far a second scan was from the first.
4. **Print.** Pick a design and download the files.

Your photo and your readings stay in your browser. Nothing is uploaded.

## What you can print

Every design comes from the same scan, so you can start small.

| Design | Size | Notes |
|---|---|---|
| Paint cards | 48 x 101 mm each | One card for each color, art on top and photo below. One color per card, so any printer that can pause for a filament change can make them. |
| Stamp sheet | 8 x 8 inches | Sixteen stamps with tear lines between them. The backs say which are the art. |
| Panel | 8 x 8 inches | The sixteen patterns as one square. |
| All the numbers | 8 x 8 inches | An 8 by 8 grid with one square for every spot and color of light. |

Sheets with four spots are half as tall. The page can fit a whole design into four filaments, or use the closest filament for every spot and split it into several prints.

How long they take on a Snapmaker U1, going by OrcaSlicer with 0.2 mm layers:

| Print | Time | Filament |
|---|---|---|
| One paint card | 31 min | 11 g |
| One strip of four stamps | 1 h 16 | 21 g |
| Four paint cards | 2 h 27 | 44 g |
| Stamp sheet with four spots | 2 h 35 | 43 g |
| Eight paint cards | 4 h 47 | 85 g |
| All the numbers, eight spots | 4 h 58 | 94 g |
| Stamp sheet with eight spots | 5 h 05 | 85 g |
| Panel with eight spots | 5 h 27 | 103 g |

## Build the sensor

| Part | Notes |
|---|---|
| Raspberry Pi Pico W | A plain Pico works too |
| Waveshare AS7341 spectral color sensor | Reads eight bands from violet to deep red, and has its own two white LEDs |
| 4 jumper wires and a USB data cable | |
| [Sensor foot](docs/parts/sensor-foot.stl) and [lid](docs/parts/sensor-foot-lid.stl) | Printed in black. [Sizes, for drawing it yourself](docs/parts/sensor-foot.md) |

| Sensor | Pico |
|---|---|
| VCC, red | pin 36, 3V3(OUT) |
| GND, black | pin 38, GND |
| SDA, blue | pin 6, GP4 |
| SCL, yellow | pin 7, GP5 |

Wire it with the USB cable unplugged, and never put the red wire on pin 39 or 40, which carry 5 volts. Then install [CircuitPython 10](https://circuitpython.org/board/raspberry_pi_pico_w/) on the Pico and press "Copy the program to the Pico" at the bottom of the page. You can also drag everything in [`docs/pico`](docs/pico) onto the CIRCUITPY drive yourself.

## How a color becomes a pattern

Sand on a humming metal plate slides away from the parts that shake and settles in lines where the plate is still. These are Chladni figures, and every pitch has its own.

I gave each of the sensor's eight colors one figure, busy for violet and simple for deep red. A reading says how strong each color is, which sets how loud its figure is. All eight are added up, and the raised lines go where the sum is zero. The same reading always draws the same pattern.

The math is in [`pattern.js`](docs/js/pattern.js). Before drawing, the shares are squared so the strongest colors stand out more. That changes how a pattern looks, but the result page always uses the plain numbers.

## Is the difference real?

Sensors wobble. Put the foot down twice on one spot and you get two slightly different readings. That's why the scan goes around the art twice. The page calls a spot different only when the photo is at least twice as far from the art as the art was from itself, and it says so when that isn't the case.

The sensor also has limits. It reads the balance of light in a circle about a centimeter wide and knows nothing about gloss, texture or brush marks. A different phone, or the same one with night mode on, will read differently.

## Tested so far

- The program that runs on the Pico has been checked against a pretend sensor, and the page against that program, for a full 81 touches.
- All four designs slice in OrcaSlicer with its Snapmaker U1 settings.
- The fifteen filament colors in [`spools.js`](docs/js/spools.js) are real readings from December 22, 2026. The phone side of the example is worked out from a typical screen, not measured.
- Not tried yet: a printed sensor foot, and snapping a printed stamp sheet apart. Print one row or one card first.

## What's where

| | |
|---|---|
| `docs/` | The web page. `js/` has one file per job, starting with `app.js` |
| `docs/pico/` | The program for the Pico and the libraries it needs |
| `docs/parts/` | The sensor foot |
| `tests/` | Checks for the math, the scan files, the shapes and the Pico program |
| `tools/` | Makes the sensor foot, and packs the page into one file that works offline |

To run the page on your own computer with [Node](https://nodejs.org) installed, use `npm start` and open `http://localhost:8080`. `npm test` runs the checks.

## Credits and license

The code is under the [MIT license](LICENSE), so use it for anything. The solid shapes are made with [Manifold](https://github.com/elalish/manifold) (Apache 2.0). The lettering is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License). The Pico uses Adafruit's [AS7341 library](https://github.com/adafruit/Adafruit_CircuitPython_AS7341) (MIT).
