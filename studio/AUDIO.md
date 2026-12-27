# Studio neutral audio recipe v1

Module: `studio/audio-scene.js`, wired into the main Studio editor, world
document and playable export through `audio-host.js`. No new audio engine,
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

## Host wiring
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
4. Save/reopen and production offline playable export retain recipe and
   trusted stable asset IDs, not unbounded audio bytes or arbitrary URLs.
   Offline runtime includes the bounded built-in buffer factory. Existing
   facial speech remains separate. An optional explicit `audio` field is
   validated against current targets and native world dimensions before any
   history commit; absent legacy documents remain silent.

Focused Node tests exercise the actual engine spatial graph implementation
with instrumented Web Audio node ports. `tools/studio-audio-browser.mjs`
checks native OfflineAudioContext energy, direction, distance, occlusion,
mute, suspension, duplicates, cleanup and no external network. Offline
rendering proves DSP, not audibility through a physical audio device.

## Native editor and export evidence

`tools/studio-audio-world-browser.mjs` opens the normal uninstrumented
production HTML. It authors local cue+emitter and an actual operation, uses
trusted Enter activation and E interaction, verifies one native accepted
push cue with nonzero analyser RMS, verifies unchanged saved recipe and
reopens production exported HTML without autoplay. Static 256m documents
support manual source positions away from the origin and zones driven by
the real camera/listener. A native walking path enters/leaves a zone,
without creating additional events; repeated after export. No external
request or page/GL error in these proofs. The test-only native silent
sink measures actual Web Audio DSP, not physical loudspeaker output.

Only object projectile contacts and accepted supported push operations
are mapped. Ground contacts, footfalls, switch/reach objectives and visual
markers do not emit fabricated audio. The existing rigid-body ray is the
sole obstruction port; this is conservative object occlusion (not a full
room acoustic simulation or terrain acoustic ray).
