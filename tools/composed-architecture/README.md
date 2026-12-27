# Refúgio — optional composition of Travessia capabilities

Independent study; no integration into Studio or games. Dependencies are
the exact architecture #204 (995f4c7, subject to its own approval) and PBR
#203. `surfaces.js` is a host-level adapter, not an engine geometry,
material, lighting or physics solver. `scene-data.js` is scene authoring.

- `validateSurfaceBinding` associates only used architecture finish slots
  with native v1 PBR recipe objects. No arbitrary texture URLs, scripts or
  materials. The existing metric UVs and all geometry/collider attributes
  are preserved, as proven in focused tests. Unbound slots remain fallback.
  Borrowed materials are not mutated to use vertex color; the recipe defines
  the rendered palette and variation. Non-glass transparent bindings are
  refused to keep the native slot shadow policy; glass is transparent with
  broad hemispheric reflection only, not genuine refraction.
- Each mesh uses the native Three material lease. Release geometry first,
  then leases; partial acquisition unwinds. One shared 16 MiB pool uses
  quality 1 for the cottage (7 native materials, 21 textures, 7,340,004
  estimated texture bytes). This is not total driver memory.
- The original house and pavilion recipes have A/B invariance tests. The
  composed scenic variation uses fewer supported subdivisions on the house,
  plus eight path boards and four coping strips around a man-made shallow
  reflecting basin. Global preflight reserves 24 of 120 collider slots:
  84 house + 8 path + 4 coping = 96. No dynamic props created. The actual
  native Rapier character probes the closed cottage door.
- Real `generateWorld` terrain grid, existing terrain texture/mesh pipeline,
  public Poly Haven vegetation pack and wind clock, native atmospheric dome,
  daylight and shadows, `Display`/HDR when supported, actual native
  `shallowBasin` and `shallowWaterSurface` with planar reflection. The
  reflecting water is an intentionally rectangular shallow pool, not a
  river, deep water or swimming simulation. The camera is a host-authored
  demonstration orbit, not a playable character perspective.
- Same native scene, camera pose/time, geometry, colliders and lighting for
  the two material modes. Only the chosen architecture material variant is
  visible; there is no replacement renderer or reflection pass. Pool
  teardown returns to zero. Existing original texture and vegetation
  attribution and dependency licenses are included in offline HTML.

Reproduce:
```sh
node --test tests/composed-architecture-surfaces.test.mjs
node tools/composed-architecture/build.mjs
```
Open `dist/Travessia-Refugio.html` offline. Base/PBR switches the same
construction; Outra vista samples the native camera orbit. The lab
exposes an explicit sample port for verification/recording only. A
performance budget for a full game, quality of physical device output and
gameplay use are not claimed.

Native recording (optional, uses installed Chromium and FFmpeg):
```sh
CHROME_BIN=/path/to/chromium node tools/composed-architecture/record.mjs
ffmpeg -f concat -safe 0 -i recording/frames.txt -vf 'fps=24,format=yuv420p' -c:v libx264 -an recording/Travessia-Refugio.mp4
```
