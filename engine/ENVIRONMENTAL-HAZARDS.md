# Environmental contact events (opt-in pilot)

The current climate service already has one deterministic simulation clock,
rain/fog/wind/storm intensity and a soft distant flash/thunder pulse. That pulse
is cosmetic: it has no impact position, actual contact, cover or damage. This
pilot does not change the existing weather or renderer. It makes a separate
**local** event available to the host, so an authored storm may later have
both distant lightning and a physically located, telegraphed strike.

`@travessia/engine/environmental-hazards` compiles a portable version-1 recipe:

- stable hazard id and effect id; there is no HP field, strength, script,
  renderer, physics or rule for magic in its recipe;
- intensity threshold in [0,1], seed, finite authored X/Z region, interval
  between 60 and 36,000 simulation ticks, warning at least one tick and shorter
  than the minimum gap. Schedule is stateless keyed jitter, never position
  selection based on a player/target; no catch-up after a clear period;
- radius 0.1–10 m, at most 16 affected identities per event; host query limit
  128. The existing physical query owns distance, exposed/covered and contact
  geometry; it must not submit speculative targets. Equal distances use stable
  IDs, duplicates are collapsed, and effects are requested once;
- `advance(tick,intensity)` requires consecutive host simulation ticks, not
  frame time. The host supplies the existing climate's normalized storm
  value. `warning` includes immutable world position and `impactTick`;
  `impact` happens at that exact tick after re-probing native ground/cover;
  `cancelled` if weather falls below the threshold or the world surface is
  unavailable. No replay from repeated render passes, offscreen VFX, or wall
  time. The caller must stop ticking when the visit/clock is paused.
- `impactAt` must return an actual world-space hit at the chosen X/Z, or null.
  `contacts` is the host's physical/cover query; `apply` is the host's
  authorized effect request, **not** a damage executor. Requests are consumed
  before callbacks, including a callback error. Presentation receives only
  immutable IDs/positions, never live actor references.
- Checkpoint stores session, seed, canonical recipe, clock, deterministic
  next schedule, pending warning. No actor refs. On restoration, verify identity
  and schedule and restore warning presentation for the remaining ticks.
  The impact re-probes current streamed terrain. The host's checkpoint must
  be authoritative; reverting a whole game save intentionally reverts world
  history. Persistent authority/dedup (e.g. attribute operation IDs) still
  belongs to the existing effect host. Dispose cancels a visit; never move
  a pending event to another visit/stream origin without its host mapping.

## Opt-in host and evidence

Real native Rapier test creates a heightfield and physical roof. It uses the
existing `toolOcclusion`/segment queries, checks visible ground, measures
candidate distance with real actor bounds and rejects covered targets. The
existing `createWorld` fixed clock and `climate` drive the event; existing
`attributeSession` consumes the authorized health resource. Exposed target
100→79, roofed/outside/authority-rejected targets remain 100. Replaying the
accepted operation is denied. Pausing 240 frames does not move time or apply
damage. No new physics world is introduced in a consumer.

The separate Divina `createEnvironmentalImpact` pilot resolves target IDs
against the actual Game. Player damage uses existing `hurt(area)` (ward,
dash, real camera impact and normal death handling); NPC damage goes through
the existing declared combat executor with **explicit environment attribution**.
This is not a player kill or assist; no mastery, blessing bonus, mana, healing,
energy, dialogue, progress or connection defeat reward. The free-mode
ordinary hostile pilot can die and be persisted by the normal death path.
All campaign NPCs and all bosses are protected until an authored policy
determines what environmental deaths can mean for mandatory objectives.
The test amount 21 HP is a fixture, **not proposed game balance**. The optional
Vendaval pilot below is test-build only; no production default activates it.

The warning is a real ring in the existing pooled VFX runtime, followed by
an existing beam only when the authoritative impact event arrives. The
test checks emitted native batch geometry on every warning tick, zero
contact before impact, cancellation drains the warning and disposal cleans
the scene. This is geometric presentation evidence, not a rendered aesthetic
review. Later user-visible recipe can use the same event to drive the VFX
graph, native positional audio and camera/lighting. The current ambient
flash/thunder remains unchanged, not incorrectly represented as a contact.

## Vendaval opt-in world pilot

Test build only: open `dist/test-index.html?storm-hazard=1`, choose the
chapter O vendaval and use the existing Tempestade climate mode. Authored
region X[-5.5,5.5], Z[10,42], 300–540 ticks between opportunities, 72-tick
warning, 2.1m radius, 14 HP fixture. The target port admits **only the player**;
no campaign boss/NPC can be struck and no objective/credit changes. A
scenery hit above terrain cancels this open-ground-only pilot. The native
player capsule footprint, vertical gap and roof/side obstruction queries
decide contact. The attack is evaluated after actual movement/projectiles
on the existing Game tick. The weather mode remains the same one already
controlled by the game; no new weather profile.

Real world CPU/native test seed 234892: first warning tick 374, impact 446
at (-4.473493, 1.596019, 35.129236), 100→86 HP, exactly one camera impact,
flash 1, 74 native VFX segments and zero warning after contact. Thunder
reaches 1 in the existing weather bus. The warning uses the existing terrain-
projected area marker; the local bolt uses existing bounded VFX primitives
with simulation-derived elapsed time. The ambient distant flash/thunder
continues independently; local impact increases the same lighting and low
rumble state rather than introducing a new renderer/audio graph.

Save captures consumed scheduler state; actual Game restores tick 447
without replay. A pending warning may be restored on reopening, but the
existing climate begins a new visit, so an absent storm cancels it at impact.
No new climate-save semantics. Bridge activation cancels pending warning,
stops local hazard ticks, clears presentation, and resumes only in the same
visit; new chapter has a new identity. No warning is rebased across the
bridge. Default Game never creates the runtime.

Offline Chromium proof in the actual authored Vendaval (seed 234892):
3P stationary inside warning at impact 446, distance 0.399m, 100→86 HP;
1P sprint backwards under actual input before impact 803, distance 6.632m,
86→86 HP and zero targets. Both use 74 live VFX segments and flash 1 at
impact. Existing WebAudio thunder gain wrote native target 2.7+ (5 and 11
cumulative writes), with running renderer-native silent sink; this checks
the graph and timing, not physical speakers. No GL/context/page/network
errors. Captured HUD was frozen by the manual fixed-frame fixture; event
health comes from Game, not the HUD. See storm-hazard-browser.mjs.

Full regressions and balance remain release gates before enabling on
normal campaign builds. No automatic hazard in any maintained game.
