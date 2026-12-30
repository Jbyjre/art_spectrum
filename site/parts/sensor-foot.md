# Sensor foot, by the numbers

Two parts, both printed in black without supports: [sensor-foot.stl](sensor-foot.stl) and [sensor-foot-lid.stl](sensor-foot-lid.stl). The lid prints with its flat side down. All sizes are in millimeters.

The board drops in face down with the sensor over the round opening, and the plug hangs into the deep end. The wires leave through the notch. The lid's two small fingers keep the board from rattling.

## Drawing it yourself in Fusion

| Step | What | Size |
|---|---|---|
| 1 | Box with 3 mm rounded corners | 51.8 x 30 x 18 |
| 2 | Pocket for the board, cut from the top down to 8 above the bottom | 41.5 x 24, starting 7.3 from the sensor end and 3 from each side |
| 3 | Cut under the board for its small parts, down to 6.2 above the bottom | 30.5 x 19, centered, starting 7.3 from the sensor end |
| 4 | Deep end for the plug, down to 1.6 above the bottom | 19 wide, from 26.3 to 48.8 along the length |
| 5 | Round opening through the bottom, slightly wider at the top | 14 across at the art, center 11 from the sensor end |
| 6 | Notch for the wires in the far wall, open at the top | 12 wide, starting 1.6 above the bottom |

The lid is a 51.8 x 30 x 2 plate with the same corners. A 2.5 tall rim fits inside the pocket with 0.2 to spare all around, a 11.6 wide tongue fills the notch 8 down from the top, and two 3 x 3 fingers reach down 8.1 at the sensor end.

If your board is a different size, change the numbers at the top of `tools/make-foot.js` and run `node tools/make-foot.js`.
