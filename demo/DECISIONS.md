# Decisions

- **Deliverable:** game — a playable side-scrolling demo (index.html + main.js + plan.json), keyboard or `?demo=1` autopilot.
- **Budget:** 90 min (small game default); first working version by ~35 min.
- **Frame:** 480×270, shown at whole-number scale. Smallest thing that must read: the hero, 28 px (~10 % of the short side). Camera scrolls horizontally, follows the hero; scene 3 frames wide (1440×270).
- **Opening view:** the hero at the left end of the street, the pink sign and its pool on the wet street, the first overpass pillar in front, the skyline behind. `start: [0.08, 1]`.
- **Input:** words only — "a blacked-out neon city after the collapse: most of the city is dark, a few surviving neon signs buzz and flicker, rain, wet street reflecting the neon". Subject: one survivor walking through a dead cyberpunk street at night.
- **Planes:** fore (pillar and hanging cables, ink, 2–3 tones, ~10 % of the view) · play (street, barriers, ruined shopfronts, signs; darkest dark and the brightest neon) · mid (towers with dead windows, broken overpass; value 15–40) · far (skyline in smog; value 20–35, haze .6) · sky (smog, purple-navy, lightest at the horizon glow).
- **Shapes:** sky; far skyline outline; three mid towers (recipe, varied); broken overpass deck + fallen slab; street slab; a concrete barrier (jumpable); two ruined shopfronts; 5 neon signs (lights); fore pillar; fore cables.
- **Forms:** towers flat + panels; overpass plane pitch; street plane to a horizon edge (wet, reflective); shopfronts relief; barrier relief; pillar round cylinder.
- **Materials:** concrete (cool grey-violet, courses), glass panels (dark, gloss), wet asphalt (reflect .35, gloss), neon (emissive 110–125).
- **Light:** key = dim cool moonlight through smog, azimuth 120, elevation 35, #6a74a8, intensity .45; fill near .28 far .38 (a dark city). Lamps: every neon sign is a real light (pink #ff3c8c, cyan #2ee6ff, amber #ffb040, violet #b060ff), radius .3–.4, landing on the wall behind and the wet street. Air: purple smog #2e2846 from .2 to .7. Reflections: the street mirrors the signs.
- **Motion:** two signs flicker (cycle 0.7–2.3 s), cables sway in the wind, rain falls over the whole frame, the hero walks/jumps.
- **Palette:** concrete ramp, asphalt ramp, glass ramp, smog ramp, 4 neon ramps mixed with concrete and asphalt (mixRamps), hero ramps; ≤ 256. Accent = neon, < 3 % of the frame.
- **Sound:** none in this demo.
- **Anchor:** none
- **Regions to check:** street under the pink sign (wet, reflective, pink pool) · shopfront wall (concrete courses, lit by the cyan sign) · mid tower (dead glass panels, darker than play) · far skyline (low contrast, in smog).
- **Out of scope:** enemies, combat, UI, sound; no copying of any existing game's art.
