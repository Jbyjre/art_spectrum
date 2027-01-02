# Art Spectrum

Turn a photo of your art into a sculpture you can 3D print in parts.

![The page at step 4. A clay landscape has turned into puffy blobs with deep lace: gray mountains, a blue river, green land, a small hill and a red barn, standing on a black oval base. The photo and its shapes are in the corner, and the patterns to pick from are on the left.](site/preview.png)

**Use it here: [art-spectrum.pages.dev](https://art-spectrum.pages.dev)**

Take a photo of any art you made, and its shapes become puffy blobs in its own colors. Then slide a small light sensor over the real thing, the way you'd rub a crayon on paper over a coin. Where the surface is rough, lace opens into the blob, and behind it is a second lace, and a third. Where it's smooth, the blob stays smooth. You print it in a few plates and pin the parts together.

Everything you need to make one is in here: the [page](site/index.html), the [Pico's program](site/pico/sensor.py) and an [example picture](site/example.svg).

## Make one

You can go through all five steps without a sensor. Rub a crayon over thin paper on your art and photograph that, or paint the lace on with the mouse. A blob you leave alone gets lace all over.

1. **Photo.** Open a photo of a painting, a drawing, a clay piece, anything, or a whole pile of photos at once. iPhone photos (HEIC) open too. With more than one, the page asks if they show the same art. If they do, it keeps them together and takes the shapes from the clearest one. If they don't, each photo becomes its own piece, and the row at the top goes from one to the next. The page finds the art, crops to it and fades the room. If it got that wrong, press "Draw around it" and draw a line around your art, or press "Whole photo".
2. **Shapes.** The page finds up to 12 of them, and thin ones like a river get wide enough to print. If something is missing, open "Fix the shapes", press Add and click it on the photo. Then it gets its own shape, even a tiny sun in an empty sky. You can also draw, erase, split, join, rename or leave out shapes. Colors that were left out are listed there too, and one click brings each one back.
3. **Scan.** Connect the sensor and hold the bare board like a pencil: steep, with the short edge next to the chip on the art. The first slide goes over a smooth table, so the page learns how steady your hand is. Then it shows a dot and an arrow on one part at a time. Touch down at the dot, slide to the arrow in about 3 seconds, and lift. The lace appears while your hand moves, and a short sound tells you it was kept, so you can watch the art. If a slide was too quick, got stuck halfway or floated above the art, the page says so and asks for that row again. One slide for each blob is enough, more rows give more detail, and you can do them in any order or skip some. If too much or too little lace shows up, one slider changes how much roughness counts, also for slides you already made.
4. **Sculpture.** See it puff up in the colors of your art. Drag to turn it, and press a blob to squish it. Choose puffy blobs or soft hills, and pick a pattern or upload one you made. Look at it from all sides and change the size, the roundness and how deep the pattern goes. "Save a picture" keeps what you see as a big picture, 2400 pixels wide. You can also save flat outlines as DXF or SVG for Fusion.
5. **Print.** Pick your printer, or the Snapmaker U1 and the Prusa MK4 together. The page shares the colors out so that both are done at about the same time. You get one 3MF file for each plate with the print settings in it, every part as an STL, and a parts list that says what to start first and how it all goes together. Any filament works. The page suggests the rolls closest to your paint and shows the sculpture in those colors. It also says how many parts are scanned, so you don't print the version from before the scan.

Everything can be undone, also after you close the page. Your photos, shapes and readings stay in your browser. Save project puts all your pieces in one file, as a backup or to move them to another computer. A piece you take off the page stays under "Art you took off the page" for a week. After the first visit the page also opens and works without the internet.

The page also keeps every number the sensor sent, exactly as it came in. Under "More options" in step 3 you can save them as a spreadsheet, with the time, the lights, all eight colors, and what your hand was doing.

The sensor connects in Chrome and Edge on a computer, Firefox 151 or newer on a computer, and Chrome 148 or newer on an Android phone. iPhones and iPads can't connect to it. Everything else works in any current browser.

## The two sculptures

**Puffy blobs** stand up. Each blob is two halves, front and back, pinned to a thin black plate that slides into a base. This one is the easiest to recognize.

**Soft hills** lie down. The picture becomes a floor plan, low in front and tall in back, with every part standing in a shallow tray.

Nothing needs supports. A printer with one nozzle never has to change filament in the middle of a plate, and the U1 switches between its four toolheads by itself. Each part has a number underneath, and the plate or tray has the same number where that part goes.

The page writes the print files for the printers you pick in step 5. With the U1 and the MK4 together it gives each printer its share, so both finish at about the same time.

If you only have the U1, print the plate, base and pins in one of the colors of your sculpture. Then four rolls are often enough, and nobody has to change one. When it takes two plates, the first one gets the whole front, with the base and the pins. That's the longer one, so start it in the evening, and in the morning you can put the front together while the back prints. My clay mountains take 5 h 30 for the front and 4 h 20 for the back that way, 170 mm wide and with lace everywhere. At 160 mm it all fits on one plate, in 8 h 20.

| Print | Size | U1 and MK4 together | U1 alone | MK4 alone | Filament |
|---|---|---|---|---|---|
| Practice blob | 52 mm wide | 2 plates, 1 h 05 | 1 plate, 1 h 35 | 2 plates, 1 h 45 | 30 g |
| Puffy blobs, small, one color, fronts only | 100 mm wide | 1 plate, 1 h 28 | 1 plate, 1 h 28 | 1 plate, 1 h 39 | 32 g |
| Soft hills | 150 mm wide | 3 plates, 3 h 40 | 2 plates, 6 h 55 | 6 plates, 7 h | 106 g |
| Puffy blobs | 170 mm wide | 3 plates, 3 h 35 | 2 plates, 6 h 50 | 6 plates, 7 h 45 | 130 g |
| Puffy blobs, a picture with big mountains | 170 mm wide | 3 plates, 4 h 45 | 2 plates, 8 h 45 | 6 plates, 9 h 45 | 210 g |

I measured these in PrusaSlicer with the settings that are inside the files, and added 10 minutes for every plate you have to change. For the U1 I gave it the speeds from Snapmaker's own settings. They are for the deep lace, which takes the longest. On the MK4 alone the last one takes 9 h 10 with star screens, 8 h 55 with color layers, 8 h 30 with the whirlpool and 8 h 20 with ripples. Size counts for more: at 150 mm the lace takes 7 h 50, and at 120 mm 5 h 50.

The files carry the maker's standard settings for 0.2 mm layers, with a little less where nobody sees it: four solid layers under the surface and 10 percent filling. With the standard settings the same picture took over two hours longer on the MK4.

Small parts that stand tall can tip over while they print. The files for the U1 and the MK4 give those a brim, a thin flat rim around the foot that peels off by hand. If you use your own settings and the slicer warns about low bed adhesion, turn on a 4 mm brim.

Print the practice blob first. It has two blob halves, pins, a plate and a base, so it shows whether pins fit on your printer. If they're too tight, open "More options" in step 4 and raise "Room around pins" by 0.05 mm.

## The lace

A geode looks plain from outside, and through the gap you see crystals farther in. The lace works like that. The top is a shell of raised lines with ledges stepping down into each opening. Below it is a room, then a finer lace turned by 45 degrees, another room, and a third lace over a patterned floor. It reaches 24 mm down in a big blob, and the slider goes to 30. Tall blobs have lace in their sides too, up to 5 mm deep.

Nothing hangs, so it needs no supports. A printer can lean out by 45 degrees and no more, so every line of lace rises from a column as a pointed arch, and the page puts a column wherever a line would otherwise reach too far ([`geode.js`](site/js/geode.js)).

## The other patterns

It starts with the deep lace, and step 4 has four more. They all follow the sensor the same way. Smooth stays smooth, rough gets the pattern, and the rougher the art, the deeper it goes.

- **Color layers** stacks the rings of three colors. The blob's own are on top, and below them are the two colors that differ most from it.
- **Ripples** adds up waves from the color's own numbers and cuts them like steps, with a thread on every edge.
- **Star screens** has four screens of eight-pointed stars, each finer and deeper than the one above.
- **Whirlpool** has stars that turn 8 degrees with every step down.

These are cut straight down from above, so nothing hangs and they print without supports too. One repeat is 40 mm wide, with its middle on the fattest spot of the blob. On slim blobs it shrinks, down to 25 mm.

### Make your own pattern

1. In Fusion, make a box 40 mm wide, 40 mm deep and 14 mm tall. Any other program that makes solid shapes works too.
2. Cut your pattern into the top, from above. Leave 2 mm at the bottom, so 12 mm is the deepest cut.
3. The box repeats like a tile, so a shape that runs over one side has to come back in on the opposite side.
4. Right-click the body, pick Save As Mesh, choose STL, and save it. 3MF and OBJ files work too.
5. In step 4 of the page, pick "My own" and choose the file.

If something is wrong with the file, the page says what it is. It fixes what it can, like a file in inches, a box lying on its side, a hole all the way through, or walls too thin to print. Your pattern shows on the sculpture right away and is saved with your project, and one tap brings the lace back. No Fusion? "Try an example" puts a pattern of round steps on your sculpture.

## For Fusion 360

Step 4 saves a DXF and an SVG in millimeters. Every blob has its outline on one layer and each lace depth on its own, named after the part and the depth: `P1F_LACE1_1-0MM` is the first ledge of blob 1F, 1.0 mm down. Insert the DXF on a sketch, then cut each layer to the depth in its name. `ROOM1` is the hollow under lace 1, and lace 2 is its floor. The other patterns have one layer for each step, like `P1F_PATTERN_3-7MM`.

## Build the sensor

| Part | Notes |
|---|---|
| Raspberry Pi Pico W | A plain Pico or a Pico 2 works too |
| Waveshare AS7341 spectral color sensor | Reads eight bands from violet to deep red, and has two white LEDs of its own |
| 4 jumper wires and a USB data cable | |

| Sensor | Pico |
|---|---|
| VCC, red | pin 36, 3V3(OUT) |
| GND, black | pin 38, GND |
| SDA, blue | pin 6, GP4 |
| SCL, yellow | pin 7, GP5 |

Wire it with the USB cable unplugged, and never put the red wire on pin 39 or 40, which carry 5 volts. Then drag one file onto the Pico, once: [CircuitPython](https://circuitpython.org/downloads?q=pico) for your board. Hold the BOOTSEL button while you plug it in, and a drive opens for it. There is no program to copy, because the page sends it over each time it connects.

Before you do a whole piece, try the [test page](https://art-spectrum.pages.dev/test). Two slides tell you if the sensor feels the surface of your art.

## How it feels a bump

The front edge of the board rides over the bumps, and the chip sits just behind it with two white LEDs beside it. Every bump lifts the chip a little and throws a small shadow, so the light that comes back jumps. The page takes about 90 readings a second and looks at how big those jumps are, spot by spot. Small jumps mean smooth, and that spot stays plain. Bigger ones mean rough and open the lace, and the bigger they are, the deeper it goes.

A hand sways and tilts, which changes the light too. But it does that slowly, and bumps go by fast, so the page takes out everything that changes slower than about a third of a second. What is left of your hand shows up in the slide over the table, and a spot has to jump more than that to count as rough.

Dark paint sends back less light, so brightness alone would fool it. Paint changes the mix of colors that comes back, and a bump hardly does. When the mix changes in the middle of a slide, the page knows the paint changed and measures each paint against itself ([`rub.js`](site/js/rub.js)).

## How a color becomes lace

Sand on a humming metal plate slides away from the parts that shake and settles in lines where the plate is still. These are Chladni figures, and every pitch has its own.

I gave each of the sensor's eight colors one figure, busy for violet and simple for deep red. A reading says how strong each color is, and that sets how loud its figure is. All eight are added up. The lines go where the sum is zero and the lace cuts deepest between them, so the same reading always draws the same lace. The math is in [`pattern.js`](site/js/pattern.js).

The round tops come from soap films. A film stretched over a hole and blown up from below has the same curve everywhere, and the page solves for that height over each blob's outline ([`balloon.js`](site/js/balloon.js)).

## What the sensor can and can't do

In the tests, a pretend hand holds the board and slides it over drawn surfaces. Held steep with its edge on the surface, it gave lace to less than 1 percent of a smooth one. Clay with bumps of 1 mm got lace on about 95 percent and brush marks of 0.6 mm on about 80 percent. Marks of 0.3 mm came through about half the time, and 0.1 mm counts as smooth. Two ways of holding it don't work. Hovering above the art reads almost everything as smooth, because a hand in the air moves up and down more than the bumps do. Lying nearly flat, the light jumps from every small tilt, so smooth parts can come out rough.

It can't see gloss. Two paints of the same hue, one light and one dark, can look like one step up or down where they meet. The page takes the room's light out of every reading by blinking the LEDs off every ninth time.

The list starts with 15 rolls I read with this sensor. Another sensor, or another batch of the same filament, will read a little differently.

## What was tested, and what wasn't

`npm test` scores the page on 61 pictures: clay, pottery, folded paper, crayon, watercolor, cloth, walls and more, with hands, shadows and messy tables around them. 55 are real photos and 6 are drawn views of a clay landscape on a desk. For each one I wrote down which shapes have to be there and which things belong to the room. The last run kept 93.6 percent of the shapes, let in 4.0 percent of the room, and gave the same answer 93.7 percent of the time when the crop, the size or the light changed. With the same photos shrunk to 200 pixels wide it still kept 89.4 percent. A change to the code that makes one of these much worse fails the test.

It also takes 18 drawn pictures all the way to print files, from a kid's crayon drawing to a nearly blank page. Every part has to be closed, pinned, inside the bed of both printers, and printable without supports. Then it makes:

- Hundreds of slides with a pretend hand that sways, tilts, trembles and changes speed: too fast, very slow, sideways, hopping over a ridge, on black paint or glitter, under a flickering lamp or a passing cloud, stuck on one number, or unplugged halfway. Each one has to put lace on the rough part and not on the smooth part, or say what went wrong.
- Sculptures from awkward shapes, like thirty colors, a bridge on two feet or a single tapped dot, and with every slider pushed to its ends.
- A thousand damaged project files, which have to open safely or say why they can't.

What still goes wrong: quilts and other art with many small patches come out simpler than they are, and in a crowded photo a bit of the room can get in. Drawing a line around your art in step 1 fixes the second problem.

`npm run test:browser` opens the page in a real browser, goes from a picture to print files, and clicks around at random.

Not tried yet:

- None of the sculptures has been printed. They have been sliced in PrusaSlicer.
- The U1 files follow the way Snapmaker Orca's code reads a project, but nobody has opened one in that program yet.
- The sensor's program has run on an emulated Pico with a pretend sensor chip. This version hasn't read a real painting.
- Nobody has slid the real sensor by hand with this version. Studies say how much a hand trembles, but how far it sways is my guess. The slide over the table is there so a wrong guess does no harm.
- Connecting from a phone hasn't been tried.

## For people who code

The page is plain JavaScript with no build step. `npm start` serves it, `npm test` runs the checks, `npm run test:browser` clicks through the whole page with a pretend Pico, and `python -m unittest tests/test_pico.py` checks the Pico's program. [DECISIONS.md](DECISIONS.md) says why some things are the way they are.

The solid shapes are made with [Manifold](https://github.com/elalish/manifold). The art finder is [U2-Net-p](https://github.com/xuebinqin/U-2-Net) with a small part I trained on top, and [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2) tells it what stands up from the table. Both run on [ONNX Runtime](https://github.com/microsoft/onnxruntime). iPhone photos open with [libheif](https://github.com/strukturag/libheif), unchanged from [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7 and under its own LGPL license. The MK4 settings are [Prusa's own](https://github.com/prusa3d/PrusaSlicer) with [four changes](site/vendor/mk4-LICENSE.txt), under the AGPL. The letters are [DynaPuff](https://github.com/googlefonts/dynapuff), [Nunito](https://github.com/googlefonts/nunito) and [Archivo](https://github.com/Omnibus-Type/Archivo), under the [Open Font License](site/fonts/OFL.txt). The test photos have [their own credits](tests/real/CREDITS.md).

[MIT license](LICENSE)
