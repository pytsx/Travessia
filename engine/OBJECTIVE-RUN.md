# Monotonic objective runs — first increment of #139

`objectives(spec, handlers)` remains the named-condition API used by game code.
`createObjectiveRun` composes that API with a deterministic, visit-scoped
state machine. No new simulation clock or game-specific logic is introduced.

```js
import { createObjectiveRun } from '@travessia/engine'
const run = createObjectiveRun(spec, handlers, { visit: 'island-visit-7' })
const transition = run.step(authoritativeGameFacts)
if (transition !== null) {
  // The host can record this accepted transition; engine grants no reward.
  record(transition)
}
const snapshot = run.snapshot()
```

- The existing `spec.quests` array declares stable unique objective IDs
  and at most one `next` successor per node. The run validates the entire
  graph (maximum 256, no cycle or unknown successor), copies/freezes its
  declarations, and registers the same named handlers used by
  `objectives`. Optional `initial` chooses an authored starting node.
- The host chooses its own fixed-tick or event boundaries. `step(context)`
  evaluates the **current** condition once and returns a frozen
  `{game, visit, sequence, from, to}` transition, or `null` if the condition
  is not met or the run is complete. Successful transitions are monotonic;
  `to:null` completes a terminal objective. Repeated ticks with unmet/finished
  objectives cannot re-emit accepted transitions. A failing handler does
  not advance the run. No implicit rewards, spawns, kills, saves, UI or timer.
- `current`, `lastCompleted` and `finished` are read-only projections.
  Snapshots contain a version, game/visit/initial, current objective and
  ordered completed prefix. `saved` on construction restores only a valid
  prefix for the same game and visit (rejects unknown/cross-visit/malformed
  state), without calling conditions or replaying events:
  `createObjectiveRun(spec, handlers, { visit, saved: snapshot })`.
  A host still validates its domain facts/checkpoint *before* accepting a
  persisted snapshot: structural validity is not evidence that a player
  actually rescued someone, earned a reward or defeated a guardian.
  Starting a new visit is an explicit new runtime; no shared global state.
- Script predicates and content remain in their owning application, not
  JSON or engine. The first supported graph is the existing deterministic
  single-successor model; general branching and actor-pool ownership remain
  separate from the objective runtime.

## First real consumer: Titanic

The original rescue and dock conditions (`pending.length === 0` and
`transfer === 1`) are unchanged. Voyage now advances a per-run objective
state instead of managing the current quest through a mutable field. It
still boards each swimmer only after the original assist window, then
moves to docking after the ninth rescue and wins only upon completing its
transfer. The historic completed `quest` label remains **dock**. No
physics, timers, controls, UI, scoring, difficulty or save schema changed.
Titanic uses no new persistent save format.

The original physical pilot test now also checks accepted prefixes across
three, nine and all rescues/docking, no repeat after win, and fresh run
isolation. The engine tests cover restoration, monotonic transitions,
duplicate refresh, invalid/foreign saves, graph cycles, and predicate
failure. The compiled Titanic browser suite also drives the same route with
fixed-tick helm/power/assist inputs, no teleport, checks the eighth/ninth
rescue prefixes and native win panel.


## Second real consumer: Divina

`Mission.refresh` rebuilds the objective run's accepted prefix from the
actual saved landmark, choice and guardian facts. Unlike Titanic's single
monotonic visit, it deliberately re-evaluates the prefix on each refresh:
a restored or rolled-back fact must close the passage again. The projection
does not send transitions, grant rewards, change the save format or replace
story/target/pressure rules.

`createEncounterScheduler({ initialDelay, saturatedDelay, retryDelay,
maxBurst })` owns bounded delay, accepted serial and quota. The host supplies
its actor array, a read-only `expired(actor)` predicate, synchronous
`remove(index, actor)` and `create(serial)` callbacks. Remove must release
one actor through its existing owning system; accepted factory must append
exactly one actor, denied factory none. The engine never performs a spawn or
release independently. Return value is the accepted count and `lastBatch`
is an immutable latest result (reason, first serial, attempts, accepted
count, delay), not a replayable gameplay event. Null pressure pauses all
work; `advanceSoon` only shortens the current delay. The actual game owns
cleanup of projectiles/guardian completion and the renderer's existing
resource pools.

`sampleEncounterPosition(maxAttempts, sample, allowed)` preserves the host's
seeded order and returns the first accepted position or undefined; it never
creates a fallback. The Divina supplies exactly the existing 36 candidates,
terrain depth/bridge/slope, obstacle and separation, and guardian visibility
tests, and preserves the original authored guardian fallback. The scheduler
uses the original 3-second initial delay, 0.75-second saturated retry,
1-second unavailable retry, progress acceleration and chapter pressure.
It does not change reinforcement kinds, IDs, distances, values or saves.
