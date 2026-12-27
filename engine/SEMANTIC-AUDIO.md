# Semantic effects cues (#134)

`createAudioCues(existingSpatialMixer, registry, {limit,seenLimit})` consumes
accepted game events; it does not synthesize a new music, voice or audio
engine. Game-owned registry maps cue IDs to a local buffer provider, category,
priority, world/listener anchor and the existing mixer options. A world loop
requires a stable emitter; listener one-shots use the existing ear position
at emission. Missing/failed assets are suppressed, with no network fallback.

- `emit({id,cue,emitter,at,position,material?})` accepts a one-shot event;
  its copied position and metadata are immutable. Bounded recent IDs suppress
  duplicates, and per-emitter timestamps discard late older events. Emitter
  clocks and seen IDs are bounded by `seenLimit` (default 512), reset at
  world boundaries; hosts must use stable unique accepted event IDs.
- `loop({cue,emitter,at,position})` updates one continuous world source
  without allocating per render. It can be recreated after natural end,
  mute or scene reset from a **current** explicit update.
- Budget selects lowest-priority/oldest eligible one-shot when full. It
  never steals a loop, higher-priority source or external mixer voice. A
  registry's cap cannot exceed the spatial mixer's cap.
- `category(name,gain)`, `mute`, `suspend`, `stopEmitter`, `reset`,
  `translate(dx,dy,dz)`, `dispose` manage effects lifecycle. Muted,
  suspended, failed or suppressed one-shots are consumed, not queued for
  replay. Active gain updates preserve existing occlusion. Rebase changes
  the active world-source coordinate frame, not the accepted event history.
- Underlying `spatialAudio` remains the sole Web Audio mixer/panner,
  lowpass/occlusion/reverb and voice allocator. It exposes active-handle
  and gain queries and disconnects envelope nodes on both natural end and
  failed source start. No change to direct existing callers' mix options.

## First real consumer: Titanic
Existing local noise/signal buffers, mixer levels/rate/slices/reference/cutoff,
wind/motor/weather and rescue logic are kept. Boat surf loop updates one
emitter; fixed simulation splash and impact use their actual accepted
timestamps; storm edge and periodic survivor beacon remain deduplicated;
the main game loop reports actual rescue/integrity transitions once.
Scene/mute/pause/resume/dispose are explicit. No song/recording added;
this audio API is separate from gameplay's semantic hearing.

`node tools/benchmark-audio-cues.mjs` measures dispatch CPU p95 for two
attempts per accepted event and actual mixer-port allocations/suppressions.
Unit tests instrument the real mixer graph to prove all created voice and
envelope nodes disconnect. Browser `tools/acoustic-browser.mjs` uses actual
OfflineAudioContext and existing acoustic assertions plus semantic cue
deduplication, rebase and energy. Divina's voice, soundtrack and SFX are
untouched by this first consumer; migrating its accepted footfalls/impacts/
casts is a subsequent #134 slice, not claimed complete.
