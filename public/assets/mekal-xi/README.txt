PIXEL FOOTBALL - MODULAR SOCCER SPRITES, KITS OF ALL 211 NATIONAL TEAMS, PITCH TILES & PROPS
========================================================================================

Thank you for downloading! Everything is pixel art, PNG with transparency, CC0 (public domain).

CHARACTERS (Characters/)
------------------------
Male and female players built from separate, perfectly aligned layers. Every layer sheet has the SAME layout,
so you just draw them on top of each other (same position, same frame):

   1. Extras/<Gender>/Shadow.png          (optional ground shadow)
   2. Body/<Gender>/Body_<Gender>_<Skin>.png      8 skin tones
   3. Kits/<Gender>/<Group>/<Kit>.png             shirt + shorts + socks (+ gloves for goalkeepers)
   4. Boots/<Gender>/Boots_<Color>.png            10 colors
   5. Extras/<Gender>/CaptainArmband.png  (optional)
   6. FacialHair/Male/<Style>/<Style>_<Color>.png (optional) Beard, Goatee, Mustache, Stubble
   7. Hair/<Gender>/<Style>/<Style>_<Color>.png   (optional) 18 styles x 10 colors (bald = no hair layer)
   8. Extras/<Gender>/Card_Yellow.png or Card_Red.png  (only on the ShowCard rows)

Male and female bodies have slightly different shapes, so use kits/boots/hair from the same gender folder.
Ready-made composited sheets are in Examples/.

SHEET LAYOUT
------------
Frame: 48x48 px. Sheet: 6 columns x 72 rows = 288x3456 px. Feet (pivot) at x=24, y=44 of each frame.
Each animation has 4 rows in this order: down (facing camera), up (back), right, left.
  Rows   0-  3  Idle         4 frames  loop breathing, relaxed arms
  Rows   4-  7  Walk         6 frames  loop walk cycle
  Rows   8- 11  Run          6 frames  loop sprint cycle (2 airborne frames)
  Rows  12- 15  Kick         6 frames  once power shot with the right foot - frame 4 = ball contact
  Rows  16- 19  Pass         4 frames  once short side-foot pass with the right foot - frame 3 = ball contact
  Rows  20- 23  Header       6 frames  once jump + header - frame 4 = ball contact (stays in place)
  Rows  24- 27  SlideTackle  6 frames  once slide tackle: run-in, drop, slide x3, stop
  Rows  28- 31  ThrowIn      6 frames  once both hands over the head, release on frame 4
  Rows  32- 35  Celebrate    6 frames  loop jump with both fists up (loops)
  Rows  36- 39  Dejected     4 frames  loop hands on the head (loops)
  Rows  40- 43  Fall         6 frames  once trip, fall forward, lie on the ground (hold the last frame)
  Rows  44- 47  GKReady      4 frames  loop goalkeeper ready stance (loops)
  Rows  48- 51  GKDiveLeft   6 frames  once goalkeeper dive to his/her own left
  Rows  52- 55  GKDiveRight  6 frames  once goalkeeper dive to his/her own right
  Rows  56- 59  GKCatch      4 frames  once catch a high ball and hug it to the chest
  Rows  60- 63  Whistle      4 frames  once referee blows the whistle
  Rows  64- 67  ShowCard     4 frames  once referee raises a card (use the Cards layer)
  Rows  68- 71  Point        4 frames  once referee / captain points forward

characters.json has: rows, frame durations, loop flags, ball contact frames, and per-frame anchors
(handL, handR, footL, footR, head, hip) for every view - put the ball on the foot or in the hands.

KITS (487 per gender)
------------------------
Countries/<Confederation>/<FIFA code>_<Name>_Home|Away.png - all 211 FIFA member associations
(UEFA 55, CAF 54, AFC 46, CONCACAF 35, OFC 11, CONMEBOL 10). Traditional colors and patterns
(stripes, sash, checks...), no badges, logos or sponsors.
Goalkeeper/ - 14 GK kits (long sleeves + gloves, 2 retro with long pants)
Referee/    - 7 referee kits
Club/       - 28 generic patterned kits (stripes, hoops, halves, sash, checks, pinstripes, V, yoke...)
Plain/      - 16 single-color kits
Previews/Kits/ shows every kit.

PITCH (Pitch/)
--------------
Stadium_Horizontal_2656x2000.png and Stadium_Vertical_1936x2720.png - COMPLETE STADIUMS ready to use:
pitch + goals + corner flags + LED boards + stands full of fans + dugouts + tunnel + scoreboard + floodlights
+ TV cameras (pitch line coordinates in Stadium_Info.json).
FullPitch_2240x1520.png - full-size pitch in real proportions (104 x 68 m, 20 px = 1 m, 4 m run-off),
mowed stripes, all markings. Pitch_Tileset_16x16.png + Pitch.tmx (Tiled map) + Pitch_TileIndices.csv
rebuild the same pitch from 224 unique 16x16 tiles. Ground_Tiles_16x16.png: grass variations, worn grass,
dirt (street football), sand, concrete, running track + edges, futsal wood court, tiles, mud and stud-mark
overlays (names in Ground_Tiles.json).

PROPS (Props/)
--------------
109 items, animated ones as horizontal strips (frame size in props.json):
Balls (8 designs, rolling 8 frames + shadow), goals (front with net shake, back, both ends of a horizontal
pitch, side view, mini goal),
corner flags (waving), LED ad boards (no text), dugout, bench, scoreboard + 7-segment digits,
floodlight, stands tiles (seats in 6 colors, stairs, rail, roof), 12 animated fans + crowd strip,
trophies (gold/silver/bronze cups, globe trophy, golden ball/boot/glove), medals, podium,
training gear (cones, markers, pole, free-kick wall, hurdle, agility ladder, ball bag, bottles,
tactics board), substitution board, TV camera, VAR monitor, stretcher, medical bag, cooler, tunnel,
FX (kick dust, slide dust, impact, speed lines, confetti, firework, net ripple, whistle notes, dizzy stars, sweat)
and 16x16 UI icons.

LICENSE
-------
CC0 1.0 Universal - free for personal and commercial projects, no credit required (credit is appreciated!).
Team colors are generic; no official crests, logos or trademarks are included.
