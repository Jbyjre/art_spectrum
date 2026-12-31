# Art Spectrum

Turn a photo of your art into a sculpture you can 3D print in parts.

![A mountain, a sun, a lake and a red house as puffy blobs, smooth on their high spots with lace sunk into the dips, on a black oval base.](site/preview.png)

**Use it here: [art-spectrum.pages.dev](https://art-spectrum.pages.dev)**

Take a photo of your art, and its shapes become five to eight puffy blobs. Then slide a small light sensor over the real thing, the way you'd rub a crayon on paper over a coin. Where the surface dips, lace sinks into the blob. Where it's high, the blob stays smooth. You print one filament at a time and pin the parts together.

It's a high school art project. Everything you need to make one is in here: the [page](site/index.html), the [Pico's program](site/pico/sensor.py), the [sensor foot](site/parts) and an [example picture](site/example.svg).

## Make one

You can go through all five steps without a sensor. Rub a crayon over thin paper on your art and photograph that, or paint the lace on with the mouse. A blob you leave alone gets lace all over.

1. **Photo.** Open a photo of a painting, a drawing or a clay piece and crop it to the art.
2. **Blobs.** The page finds them by itself. Tap the photo to add one, tap a dot to remove one, or mark the table and wall as not the art. Anything you tap gets its own blob, even a tiny sun in an empty sky.
3. **Rub.** Connect the sensor. The page shows a dot and an arrow on one blob at a time: set the foot down on the dot, slide to the arrow in about 3 seconds, and lift. The lace appears while your hand moves, and a short sound tells you it was kept, so you can watch the art. One slide for each blob is enough, more rows give more detail, and you can do them in any order or skip some.
4. **Shape.** Choose puffy blobs or soft hills, look at it from all sides, and change the size, the roundness and the lace. You can also save the flat outlines as DXF or SVG for Fusion.
5. **Print.** Download one 3MF file for each filament, every part as an STL, and a parts list with the order to put it together. Any filament works. The page suggests the rolls closest to your paint.

Everything can be undone, also after you close the page. The photo and the readings stay in your browser. Use Save project to keep a copy or move it to another computer.

The page also keeps every number the sensor sent, exactly as it came in. Under "Every reading" in step 3 you can save them as a spreadsheet, with the time, the lights, all eight colors, and what your hand was doing.

The sensor connects in Chrome and Edge on a computer, Firefox 151 or newer on a computer, and Chrome 148 or newer on an Android phone. iPhones and iPads can't connect to it. Everything else works in any current browser.

## The two sculptures

**Puffy blobs** stand up. Each blob is two halves, front and back, pinned to a thin black plate that slides into a base. This one is the easiest to recognize.

**Soft hills** lie down. The picture becomes a floor plan, low in front and tall in back, with every part standing in a shallow tray.

Nothing needs supports or a filament change in the middle of a print. Each part has a number underneath, and the plate or tray has the same number where that part goes.

Slicer times for my first piece, a clay landscape in four filaments plus black. These come from OrcaSlicer with each printer's standard 0.2 mm settings.

| Print | Size | Plates | Snapmaker U1 | Prusa MK4 | Filament |
|---|---|---|---|---|---|
| Practice blob | 52 mm wide | 2 | 1 h 21 | 1 h 49 | 33 g |
| Puffy blobs, small, one color, fronts only | 100 mm wide | 1 | 2 h 25 | 3 h 04 | 62 g |
| Soft hills | 150 mm wide | 5 | 7 h 24 | 9 h 49 | 225 g |
| Puffy blobs | 170 mm wide | 5 | 9 h 47 | 12 h 13 | 268 g |

Print the practice blob first. It has two blob halves, pins, a plate and a base, so it shows whether pins fit on your printer. If they're too tight, raise "Room around pins" by 0.05 mm.

## Build the sensor

| Part | Notes |
|---|---|
| Raspberry Pi Pico W | A plain Pico or a Pico 2 works too |
| Waveshare AS7341 spectral color sensor | Reads eight bands from violet to deep red, and has two white LEDs of its own |
| 4 jumper wires and a USB data cable | |
| [Sensor foot](site/parts/sensor-foot.stl) and [lid](site/parts/sensor-foot-lid.stl) | Printed in black. The [narrow insert](site/parts/sensor-foot-insert.stl) is for art with small dips. [Sizes, for drawing it yourself](site/parts/sensor-foot.md) |

| Sensor | Pico |
|---|---|
| VCC, red | pin 36, 3V3(OUT) |
| GND, black | pin 38, GND |
| SDA, blue | pin 6, GP4 |
| SCL, yellow | pin 7, GP5 |

Wire it with the USB cable unplugged, and never put the red wire on pin 39 or 40, which carry 5 volts. Then drag one file onto the Pico, once: [CircuitPython](https://circuitpython.org/downloads?q=pico) for your board. Hold the BOOTSEL button while you plug it in, and a drive opens for it. There is no program to copy, because the page sends it over each time it connects.

Before you do a whole piece, try the [test page](https://art-spectrum.pages.dev/test). Two slides tell you if the sensor feels the surface of your art.

## How it feels a dip

The sensor sits a fixed 8 mm above the high spots, with its own two white LEDs next to it. Light that falls into a dip travels farther and comes back weaker, so a dip reads darker. The page takes about 90 readings a second and turns that line of light into deep and shallow lace.

Dark paint also reads darker, so brightness alone would fool it. Paint changes the mix of colors that comes back, and a dip hardly does. When the mix changes in the middle of a slide, the page knows the paint changed and measures each paint against itself ([`rub.js`](site/js/rub.js)).

## How a color becomes lace

Sand on a humming metal plate slides away from the parts that shake and settles in lines where the plate is still. These are Chladni figures, and every pitch has its own.

I gave each of the sensor's eight colors one figure, busy for violet and simple for deep red. A reading says how strong each color is, and that sets how loud its figure is. All eight are added up. The lines go where the sum is zero and the lace cuts deepest between them, so the same reading always draws the same lace. The math is in [`pattern.js`](site/js/pattern.js).

The round tops come from soap films. A film stretched over a hole and blown up from below has the same curve everywhere, and the page solves for that height over each blob's outline ([`balloon.js`](site/js/balloon.js)).

## What the sensor can and can't do

It looks through a 14 mm opening, or 5 mm with the narrow insert, and feels dips about that wide. It doesn't see fine brush marks or gloss. Two paints of the same hue, one light and one dark, look like a bump and a dip to it. The page takes the room's light out of every reading by blinking the LEDs off every ninth time.

The list starts with 15 rolls I read with this sensor. Another sensor, or another batch of the same filament, will read a little differently.

## What was tested, and what wasn't

`npm test` takes 18 test pictures from photo to print files, from a kid's crayon drawing to a nearly blank page. All of them come out as 5 to 8 blobs (one has 4 when it's made as soft hills), with every part closed, pinned, inside the bed of both printers, and printable without supports. It also makes:

- Hundreds of slides with a pretend sensor: too fast, there and back, bouncing over a ridge, running off the edge, on black paint or glitter, under a flickering lamp or a passing cloud, stuck on one number, or unplugged halfway. Each one has to put the dips in the right places or say what went wrong.
- Sculptures from awkward shapes, like thirty colors, a bridge on two feet or a single tapped dot, and with every slider pushed to its ends.
- A thousand damaged project files, which have to open safely or say why they can't.

`npm run test:browser` opens the page in a real browser, goes from a picture to print files, and clicks around at random.

Not tried yet:

- None of the sculptures has been printed. They have been sliced.
- The sensor's program has run on an emulated Pico with a pretend sensor chip. This version hasn't read a real painting.
- The sensor foot hasn't been printed.
- Connecting from a phone hasn't been tried.

## For people who code

The page is plain JavaScript with no build step. `npm start` serves it, `npm test` runs the checks, `npm run test:browser` clicks through the whole page with a pretend Pico, and `python -m unittest tests/test_pico.py` checks the Pico's program. [DECISIONS.md](DECISIONS.md) says why some things are the way they are.

The solid shapes are made with [Manifold](https://github.com/elalish/manifold). The lettering is [Archivo](https://github.com/Omnibus-Type/Archivo).

[MIT license](LICENSE)
