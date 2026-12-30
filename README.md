# 3D desk portfolio

A 3D desk room in three.js that works as a portfolio. Click the things on the desk, or click the
monitor to open XD OS: a small desktop with windows, apps and a terminal.

**Live:** https://studio.xerxesduane.com

![The desk room at dusk, with the Dubai skyline in the window](public/og.jpg)

## Run it

Needs Node.js 20.19 or newer.

```
npm install
npm run dev      # http://localhost:5173
npm test         # quality steps and terminal commands
npm run build    # static output in dist/
```

## How it works

- **Baked light.** The room is built and lit in Blender (`blender/build_room.py`), then exported as one
  model with a day and a night lightmap. The browser runs no lights or shadows.
- **Adaptive quality.** The room measures its frame rate and lowers the resolution when it is slow.
- **A plain version for everyone.** Without WebGL2, or with a software GPU, visitors get a normal text
  page, and three.js is not downloaded. Search engines and screen readers read the same text.
- **Keyboard and reduced motion.** Every object has a button you can reach with Tab, and the camera
  flights are skipped when the visitor asks for less motion.

| Path | What it does |
|---|---|
| `src/content.js` | Every word in the room and in XD OS |
| `index.html` | The plain version (`main#cv`). Keep it in step with `content.js` |
| `src/main.js` | Chooses 3D or text before three.js loads |
| `src/room.js` | Loads the room, draws the screens, the blind and the dust |
| `src/app.js` | Camera, hotspots and quality steps |
| `src/os/` | XD OS: windows, apps and terminal |

Add these to the address to test: `?lite` (text version), `?q=0` to `?q=3` (force a quality step),
`?os` (open XD OS at once). `window.__room` shows the current step and frame rate.

## Rebuild the room

You only need this to change the furniture or the light. It needs Blender 4.5 and these free models and
textures from [Poly Haven](https://polyhaven.com), saved under `assets-src/polyhaven/`:

- `models/`: `book_encyclopedia_set_01`, `ceramic_vase_01`, `desk_lamp_arm_01`, `hanging_picture_frame_01`, `modern_arm_chair_01`, `potted_plant_02`, `potted_plant_04`
- `textures/`: `american_walnut_veneer`, `brown_leather`, `fabric_pattern_05`, `herringbone_parquet`, `white_plaster_02`

The models are the 1k glTF versions. Each texture folder holds `diff.jpg`, `rough.jpg` and `nor.jpg`.

```
blender --background --factory-startup --python blender/build_room.py -- preview
blender --background --factory-startup --python blender/build_room.py -- bake
```

## Credits and use

- The two Dubai photos are by Mohamed Ziyan and ZQ Lee on Unsplash, under the
  [Unsplash License](https://unsplash.com/license).
- The furniture and textures are from Poly Haven (CC0). Links are in `assets-src/CREDITS.txt`.
- There is no open-source licence on the code yet. You are welcome to read it and learn from it; please
  ask before you reuse it. The name, texts and client work are Xerxes Duane's.
