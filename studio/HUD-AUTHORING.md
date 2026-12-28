# HUD authored in the Studio

The optional `hud` field lives in the existing Studio world document. The
same validated document is used by the editor, Play, JSON save/reopen and
published offline HTML. This does not add an independent UI runtime, timeline,
objective tracker or health system.

```json
{
  "version": 1,
  "widgets": [
    {"id":"title","kind":"title","source":"static","label":"Travessia","anchor":"top-left"},
    {"id":"goal","kind":"label","source":"objective-title","label":"Objetivo","anchor":"top-right"},
    {"id":"progress","kind":"progress","source":"objective-progress","label":"Etapas","anchor":"top-right"},
    {"id":"speed","kind":"label","source":"player-speed","label":"Velocidade","anchor":"bottom-left"}
  ]
}
```

The bounded widgets are title, text and progress; four corner anchors, at
most eight elements, fixed stable IDs, labels of at most 64 characters.
Supported source choices depend on each kind:

- Static literal title or text: authored label.
- Current objective title and completed count: the existing operation trace
  for the current native visit.
- Objective progress: accepted completed objectives / authored total. The
  count text provides the accessible reading; the graphical bar is decorative.
- Actual player speed: the current native player capsule's measured motion.

When the corresponding runtime is absent, its dynamic widget stays hidden.
No made-up HP, dummy progress, static fake speed, scripts, HTML or arbitrary
selectors are authored. The host generates internal DOM IDs and compiles the
same engine binding v1 used by Divina and Titanic in #303. It applies snapshots
inside the existing Studio frame, only while the player is in the scene;
there is no new clock or loop. It retains no authority or persisted runtime
state. The overlay does not intercept pointer input.

The authoring panel is in the existing Inspector/Components, uses normal
history, validates a proposed entire plan before commit, and does not create
history merely when opening it. Undo/redo, reset, load of a legacy no-HUD
document, and export all follow the existing world lifecycle. The runtime
mount is part of the original export template, not reconstructed separately
by a publisher. A stable authored profile builds presentation nodes once;
runtime snapshots do not create DOM elements.

## Proof

```sh
node --import ./tools/test-physics.mjs --test tests/hud-bindings.test.mjs tests/studio-hud.test.mjs
node tools/build-studio.mjs
CHROME_BIN=/path/to/chromium node studio/workspace/hud-authoring-browser.mjs
```

The fixture enters normal production Studio, authors a real checkpoint and
reach objective plus the four HUD widgets, rejects an invalid label before
history, exercises undo/redo and reopen, then uses real keyboard E and S
to commit the checkpoint and reach the marker. The HUD is compared with the
existing native operation status (0/2, 1/2, 2/2), and the displayed speed
must match measured capsule motion. It then exports and completes the same
native route again in the offline HTML, with authored JSON unchanged. This
is the runtime/authoring integration gate, not a replacement for a full
arbitrary GUI editor or screenshot-led design tool.
