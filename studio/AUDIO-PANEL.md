# Neutral audio authoring panel checkpoint

New standalone modules: `audio-panel.js` (pure history transactions and
world binding validation), `audio-panel-ui.js` (accessible DOM adapter).
These consume the existing `audio-scene.js` core. No insertion into the
current shared Lab files yet.

Host mount:

```js
mountStudioAudioPanel(tools, {
  document: () => doc,
  edit: mutation => commitHistory(mutation),
  bindings: () => ({
    staticOnly: currentWorldMode === 'static',
    targets: availablePhysicalTargets // [{id,label,triggers:['push','contact']}]
  }),
  position: () => actualListenerPositionSnapshot(),
  listen: ({recipe}) => audioHost.activate(recipe),
  preview: ({recipe,emitter}) => audioHost.preview(recipe,emitter),
  stop: () => audioHost.stop(),
  mute: value => audioHost.mute(value),
  diagnostics: () => ({...audioHost.stats(),isMuted:audioHost.isMuted}),
  canEdit: () => !running && !busy
})
```

Names above are port examples, not existing Lab symbols. The host retains
one AudioContext and one scene mixer, and must cancel any pending activation
on stop/edit/world exit with a generation token before creating new voices.
Call resume synchronously inside the supplied port before first await; the
panel only invokes listen/preview on real trusted click or keyboard button
activation, never on load/sync, and never requests a physical sink. The host
owns mute persistence and pause/focus suspend. No duplicate audio graph or
voice code in the panel. Call panel.invalidate() after undo/redo, save-open,
new world, and world mode changes; panel.sync() only reads controls;
panel.diagnostics() is safe at the existing slow HUD cadence, not a new
animation loop. Dispose once when leaving the editor.

Authoring offers local source selection, gain, priority, rate, cutoff,
reference distance, one-shot slice, listener/world anchor, and manual,
zone or host-authorized target events. IDs stable across history; removing a
referenced cue is rejected. Static-only future 256m scenes may use manual
one-shots and zones at their native coordinates (not clamped to legacy ±32m).
Physical triggers are unavailable in that mode; don't invent contact event
from proximity, render or visual markers. Validate target existence against
actual world capabilities, not solely serialized names. Keep optional audio
field absent in old v1 documents; an absent field is silent.

## Minimal accepted-event wiring
- `studio/world-interaction.js` currently drains actual committed events,
  retaining only aggregate count/last target. Return bounded drain of
  immutable facts with fixed event identity and target position captured at
  commit. `studio/player.js` consumes them immediately after fixed
  `interactions.step`; no event for blocked/cancelled/unfinished action.
- `studio/world.js` actual combat effect `onContact` already receives
  contact point, item and fixed simulation time via advance; expose bounded
  one-shot facts only there (not impact particle creation/count). A host
  may initially support only object projectile contact, not ground contact
  until a stable explicit ground authority is declared. Merge both fact
  streams with disjoint stable IDs; never dispatch from rendering.
- In Lab and playable export, use the same audio host module and same
  accepted event drain. View camera supplies plain current listener snapshot;
  simulation time supplies event time; actual obstruction callback only
  from native world. Existing facial speech stays independent.
- Proof on actual editor: keyboard add cue/zone, set local asset/volume,
  position, radius and accepted target; Enter activates audio; prove running
  context and analyser RMS/onset, zone crossing/exit and no replay on pause,
  actual E push or real projectile hit once, refused action silent,
  save/reopen and production offline export. Static 256m: actual native
  coordinates at opposite edges, enter/leave zone, no play/FPS/physics
  claim beyond supported static host behavior.

`tests/studio-audio-panel.test.mjs` checks data operations including the
256m static constraints and source slice bounds. Separate
`tools/studio-audio-panel-browser.mjs` is a modular native DOM/keyboard
harness using the actual AudioContext with test-only silent sink. It is
not the full Lab or a release test, and does not establish physical
audibility.
