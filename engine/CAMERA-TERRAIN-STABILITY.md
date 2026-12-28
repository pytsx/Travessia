# Grounded terrain camera stability

Problem: strong high-frequency shake while traversing rocky terrain. This
slice changes only cosmetic terrain channels in the existing 1P follow
camera. No new physics, no new camera solver, no controls/aim/damage/FOV/
HDR change or global smoothing. Capability remains opt-in in the engine; Divina activation below is the approved product configuration.

## Causal evidence

CPU study uses real authored seed234890, actual Divina Game/KCC on
Selva, Vendaval, As Sete Marcas; rough and smooth candidate routes are
selected from existing terrain, then measured using resolved movement.
All comparison variants on each route receive the exact same body/support,
input and phase. Per-frame second difference at 60Hz estimates acceleration
RMS over samples35–109 (m/s² vertical; rad/s² angular), not physical
head acceleration or GPU benchmark.

Selva raw native eye rough versus smooth: walk 35.82 vs2.54 m/s²;
sprint82.91 vs7.01. Actual 75/75 rough walk grounded but only68/75 support
queries observed. Diagnostic ablation of slope only reduces rough walk
pitch RMS39.18→.85, roll30.77→3.45; gait-only removal barely affects
vertical14.02→13.71. Native height and support variation are implicated,
not the approved intentional bob. Slope-off is diagnostic only, not a fix.

## Bounded implementation

`createCameraTerrainStability` in existing graphics API: alpha-beta
constant-velocity ground eye tracker with repeated decaying pole, bounded
correction max8cm around accepted raw eye; normal prefilter response18,
hold last observed actual support at most50ms only while real controller
reports grounded. If no support after this boundary, publish null, never
fake a held normal. Reacquire a subsequent valid normal from neutral; the
initial hold-only candidate caused rough sprint roll +6%, so this observed
reentry defect was isolated and corrected. Real airborne, vehicle, dash,
frame discontinuity and horizontal/vertical cut reset; only 1P opts in.
Raw eye still supplies aim anchor and camera cut detection; new optional
eyeTarget feeds existing eye smoothing. No change to gait, impact, tension,
slope solver gains, steady pitch or approved half lateral roll. Actual
native support is unchanged. Default old follow calls remain identical.

Focused 16/16 tests: maximum correction, no stale support, raw aim/reticle,
unchanged legacy, constant-grade tracking steady additional error <2mm;
actual slope solver transition 90% settle increases 67ms on controlled
uniform grade, same steady gain and half roll. Real 3-chapter trace
all six rough walk/sprint cases reduce Y/pitch/roll RMS, max input correction
6.69cm, max camera Y delta4.28cm on initial Selva rough sprint.

## Native proof (original opt-in visual pilot)

Exact product `0f76e587dff12dce30b5d3153ed2ffdd52a2e421`, native Divina
test build 49.06 MiB SHA256
`18cd3449d76bf86eba9b9b7338b166a22038ef5290ae4cd738112089d11d6f15`.
At the original proof revision, test-only query `cameraStability=1` activated the pilot; product default was unchanged.
Same actual Selva route (smooth x−8/z−24/yaw0; rough x−30/z16/yaw5.497787)
and user-equivalent fixed movement input, real native physics.
750 camera samples per mode across 5 routes: exact actor, accepted aim,
native support, gait, accepted impact/composed sample, phase/material.
Independent actual View.draw native 30Hz captures72 frames per mode;
exact actor/aim/support/gait/phase/material across video frames.
HDR active, no GL/JS/network errors.

| Route | Vertical RMS before→after | Pitch RMS before→after | Roll RMS before→after |
|---|---:|---:|---:|
| smooth walk | 4.57→4.52 | 14.12→2.67 | .75→.48 |
| smooth run | 15.63→15.36 | 7.96→1.06 | 1.99→1.01 |
| rough walk | 14.02→8.52 | 39.18→13.89 | 30.77→17.01 |
| rough run | 32.20→22.10 | 53.30→14.22 | 21.92→18.54 |
| rough accepted hit | 28.52→19.77 | 53.59→16.66 | 27.13→24.48 |

Minimum camera ground clearance rough walk1.673→1.673m, rough sprint
1.660→1.650m; smooth sprint1.605→1.596m. Same actual movement path and
accepted hit authority, intentional gait unchanged. No camera below ground.
This is software-rendered native visual/functional proof, not a hardware
FPS claim or universal terrain approval. Normal playback2.4s and explicitly
labelled 0.5x replay4.8s, 216 decoded silent H264 frames.

Commands: `node --import ./tools/test-physics.mjs games/divina-comedia/tests/camera-terrain-stability-study.mjs`;
`node tools/build.mjs divina-comedia --test`;
`TERRAIN_NATIVE_OUT=... CHROME_BIN=... node games/divina-comedia/tests/camera-terrain-stability-browser.mjs`.
Native stills delivered from actual same-frame JPEG capture; later fixture
also captures optional PNG within the actual draw callback rather than
after the default framebuffer may be cleared. No source/renderer changes
after native proof.


## Approved Divina default and normal production admission

After visual approval of the exact native comparison, Divina enables this
same profile by default via `terrainStabilityRequested`. Explicit
`?cameraStability=0` returns to the unchanged legacy terrain response
in normal production. Shared engine capability still optional, no other
game/default changed, no algorithm or coefficients changed after approval.

Product `39e23f8cfaf072efa6beafb3a10d384ac8fc697d` production normal HTML
49.06 MiB (51,439,779 bytes), SHA256
`936ef545877300f2bee887052fdab68ccc39687b797fc85a76c377fe44c46d75`.
17/17 focused tests. Ordinary offline menu → free profile → Selva with
trusted clicks and W, Shift-W, pause/resume, native camera position moved
from Z42.99 to39.59 (default) /39.15 (explicit rollback), no lab or game
state injected. Both actual native renderer contexts retained antialias
true, alpha true (the pinned Three renderer's existing context attributes),
high-performance preference, no preserved drawing buffer. Actual HDR post
draws advanced2→20 in both, zero GL/JS/network errors, canvas focus restored.
This ordinary input smoke is not a matched-time causal A/B; the earlier
fixed-tick native test is the matched causal proof. Fixture only observes
the renderer's existing context from native calls (never creates one);
physical pointer lock is not asserted in headless focus fallback.

Run `node tools/build.mjs divina-comedia` then
`TERRAIN_PRODUCTION_OUT=... CHROME_BIN=... node games/divina-comedia/tests/camera-terrain-stability-production-browser.mjs`.
