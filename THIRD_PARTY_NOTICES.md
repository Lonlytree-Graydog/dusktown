# Third-party notices

## Veilspire — dialogue runner

`src/dialogue.js` is adapted from `src/systems/DialogueTree.js` in
[Lunaneco/veilspire](https://github.com/Lunaneco/veilspire).

MIT License

Copyright (c) 2026 Lunaneco

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## three.js

This project uses [three.js](https://github.com/mrdoob/three.js), which is
distributed under the MIT License. Its license is included with the installed
`three` package under `node_modules/three/LICENSE`.

## Sound effects (`public/sounds/`)

Every sound in the game is played from recordings in `public/sounds/`: 30 WAV
files plus `sprint-breath.mp3`. Each WAV file is an edited composite of CC0
(public domain dedication) recordings from the sources below: clips were
trimmed, layered/sequenced, slowed/pitched down, high-pass and low-pass
filtered for a warm low-frequency palette, normalised and resampled to 24 kHz
mono 16-bit WAV. `ambience.wav` is a crossfaded excerpt of the recording; the
four `*-work.wav` files are seamless loop montages. No other changes were made.
`sprint-breath.mp3` is the unmodified Freesound HQ preview of *Guy_RunAndBreath1*
by vadersfear (CC0), looped and gain-matched at runtime while sprinting (no edits to the file).
CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

### Sources

| Source | Author | License | URL |
| --- | --- | --- | --- |
| Impact Sounds (`impactPlate_heavy_000/002/003`, `impactMetal_heavy_003`, `impactMetal_medium_000`, `impactWood_heavy_000/001/002/003`, `impactSoft_heavy_000/001`, `impactMining_002`) | Kenney | CC0 | https://kenney.nl/assets/impact-sounds |
| RPG Audio (`metalLatch`, `doorClose_4`, `creak1`–`creak3`, `cloth1`–`cloth3`, `handleSmallLeather`, `dropLeather`, `handleCoins`) | Kenney | CC0 | https://kenney.nl/assets/rpg-audio |
| Interface Sounds (`confirmation_003`, `drop_002`, `drop_003`, `pluck_002`) | Kenney | CC0 | https://kenney.nl/assets/interface-sounds |
| 100 CC0 metal and wood SFX (`lock_open_01`, `keys_02`) | rubberduck | CC0 | https://opengameart.org/content/100-cc0-metal-and-wood-sfx |
| Lockpicking Sound (`lockpicking.wav`) | Tegurd | CC0 | https://opengameart.org/content/lockpicking-sound |
| Mechanical Sounds (`squeakyclick1`) | BMacZero | CC0 | https://opengameart.org/content/mechanical-sounds |
| Metal Interactions (`metal_button_press2`) | qubodup | CC0 | https://opengameart.org/content/metal-interactions |
| Various Paper Sound Effects (`Paper Crushed - 2`, `Paper Ripped - 1`, `Paper Sound - 1`, `Paper Sound - 2`) | Luckius | CC0 | https://opengameart.org/content/various-paper-sound-effects |
| 75 CC0 breaking / falling / hit sfx (`bfh1_hit_02`, `bfh1_hit_07`) | rubberduck | CC0 | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx |
| 37 hits/punches (`hit35`, `hit25`) | Independent.nu (submitted by qubodup) | CC0 | https://opengameart.org/content/37-hitspunches |
| Bell dings/chimes (`bell_ding2`–`bell_ding4`) | PWL | CC0 | https://opengameart.org/content/bell-dingschimes |
| 87 Clickety Clips (`click28`) | OwlishMedia | CC0 | https://opengameart.org/content/87-clickety-clips |
| 40 CC0 water / splash / slime SFX (`splash_04`, `bubble_01`) | rubberduck | CC0 | https://opengameart.org/content/40-cc0-water-splash-slime-sfx |
| Fantozzi's Footsteps (Grass/Sand & Stone) (`StoneL1`, `StoneL2`, `StoneL3`, `StoneR1`, `SandL1`, `SandL2`, `SandR1`, `SandR2`) | Fantozzi (submitted by qubodup) | CC0 | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone |
| AMB Outside 1 (`amb_outdoor1_loop.ogg`) | Kresiek The Furry | CC0 | https://opengameart.org/content/amb-outside-1 |
| Guy_RunAndBreath1 (`sprint-breath.mp3`) | vadersfear | CC0 | https://freesound.org/people/vadersfear/sounds/716947/ |

### Project files

| Project file(s) | Source recordings |
| --- | --- |
| `safe-open.wav` | `metalLatch`, `doorClose_4`, `creak3`; `impactSoft_heavy_001`, `impactPlate_heavy_003` |
| `manhole-open.wav` | `creak3`; `impactPlate_heavy_000`, `impactMetal_heavy_003`, `impactWood_heavy_002` |
| `package-open.wav` | `Paper Crushed - 2`, `Paper Ripped - 1`; `cloth1`, `cloth3`, `handleSmallLeather` |
| `trash-open.wav` | `cloth2`; `impactWood_heavy_000`, `impactWood_heavy_002`, `impactMetal_medium_000`, `impactSoft_heavy_000` |
| `safe-work.wav` | `lockpicking.wav`; `squeakyclick1`; `lock_open_01`; `keys_02` |
| `package-work.wav` | `cloth1`, `cloth2`, `cloth3`, `handleSmallLeather`, `dropLeather` |
| `manhole-work.wav` | `creak1`, `creak2`; `impactPlate_heavy_002`, `impactSoft_heavy_000`, `impactWood_heavy_001`, `impactMining_002` |
| `trash-work.wav` | `cloth1`, `cloth2`, `cloth3`, `dropLeather`; `impactSoft_heavy_001`, `impactWood_heavy_003`, `impactMetal_medium_000` |
| `ambience.wav` | `amb_outdoor1_loop` (crossfaded excerpt) |
| `step-stone-1..4.wav` | `StoneL1`, `StoneL2`, `StoneL3`, `StoneR1` |
| `step-sand-1..4.wav` | `SandL1`, `SandL2`, `SandR1`, `SandR2` |
| `land-1.wav`, `land-2.wav` | `bfh1_hit_02`, `bfh1_hit_07` |
| `hit-1.wav`, `hit-2.wav` | `hit35`, `hit25` |
| `pickup-1.wav`, `pickup-2.wav` | `drop_003`, `drop_002`, `pluck_002`; `handleCoins` |
| `talk.wav` | `bell_ding2` |
| `ui-click.wav` | `click28` |
| `vending.wav` | `metal_button_press2`; `confirmation_003` ×2 |
| `trade.wav` | `Paper Sound - 1`; `Paper Sound - 2`; `handleCoins` |
| `wish-success.wav` | `splash_04`; `bell_ding3` |
| `wish-fail.wav` | `bubble_01` |
| `round-end.wav` | `bell_ding4`, `bell_ding3`, `bell_ding2` |
| `sprint-breath.mp3` | `Guy_RunAndBreath1` by vadersfear (Freesound, CC0, direct HQ preview, no edits) |
