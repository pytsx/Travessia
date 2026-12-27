# Studio neutral audio recipe v1

Pure module: `studio/audio-scene.js`. It is not yet wired into the main
Studio editor, world document or playable export. No new audio engine,
music, narration, TTS, network requests or game rules.

A recipe contains `{version:1,cues:[...],emitters:[...]}`. Cue fields:
`id,asset,category,priority,gain,rate,reference,cutoff,loop,anchor` and
nonloop `offset,duration`. Categories effects/ambience/signal are normalized
effects gains; there is no music/voice bus. Asset names resolve only against
the trusted host registry. Starter local noise and damped bell buffers
reuse the original nonmusical formulas from
`games/titanic/src/sound.js`, with deterministic seeded noise. No external
recording or asset license changes.

Emitter fields: `id,cue,trigger,position:{x,y,z}`; a loop requires a
world-anchored spherical `zone` with `radius`. Nonloops support manual
preview or real accepted `push` / `contact` bound to a stable host
`target` identifier. The runtime plays actual accepted event positions,
not placeholder emitter transforms. A listener cue uses the mixer ear.
Cue limits: 24 definitions, 48 emitters, at most 16 voices, decoded trusted
buffers up to 8s each and 16MiB total. Unknown fields, asset IDs, invalid
numbers, duplicate IDs, unsupported triggers and impossible slices fail
closed. Target existence must be checked by the world host when wiring save.

## Host wiring proposal (one owner)
1. Add optional `audio` field to the existing world validator and use
   `validateStudioAudio` on load/save/export. Keep absent sound worlds silent.
   Validate exact current authored target IDs. Add neutral editor controls
   for cue, anchor, gain, rate, cutoff, emitter/zone transform and target.
2. On a real user gesture resume/create one host AudioContext and existing
   output bus; no autoplay policy bypass. `createStudioAudioScene(output,
   recipe,{blocked,limit})` owns its spatial mixer and cue handles, not the
   caller's context. Pass the host's existing verified obstruction callback
   only where available. Update a plain listener position/quaternion
   snapshot and fixed simulation time. The current zone is explicit;
   no timed one-shot replay. Preview action uses its own emitter clock and
   never advances simulation.
3. Dispatch a copied `accepted({id,trigger,target,at,position})` only from
   the fixed accepted interaction/contact result. Use stable event tokens,
   never render counts, and never emit on refused/cancelled actions.
   Update zone membership from current listener; stop on exit, mute,
   suspend. Call `reset` on session/restart and `translate` with the
   authoritative origin shift. Reset retains user mute/category/suspend
   choices and restores the authored coordinates. Dispose on world change.
4. Save/reopen and production offline playable export must retain recipe and
   trusted stable asset IDs, not unbounded audio bytes or arbitrary URLs.
   Offline runtime includes the bounded built-in buffer factory; require
   an actual normal UI preview and onset/zone/physical contact proof after
   wiring. Existing facial speech remains separate.

Focused Node tests exercise the actual engine spatial graph implementation
with instrumented Web Audio node ports. `tools/studio-audio-browser.mjs`
checks native OfflineAudioContext energy, direction, distance, occlusion,
mute, suspension, duplicates, cleanup and no external network. Offline
rendering proves DSP, not audibility through a physical audio device.
