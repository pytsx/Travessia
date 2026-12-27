# Sensory memory and intent (#133)

The engine provides **perception → memory → decision proposal**, not game AI
rules or movement. Existing `awareness` visibility geometry/cadence is shared;
legacy callers and the creature posture/guardian state machines remain intact.

- `createAgentBrain({range,halfAngle,memory,capacity})` owns one bounded
  collection (1–32 records). Each `record(time,{kind,sourceId,position,ttl,
  confidence})` copies an observed point, associating a monotonically timed
  vision/sound/alert/damage fact. Strength decays linearly until expiration;
  newest remembered fact wins, with deterministic type/source tie breaking.
  A live vision sample can stay `track` until the next due sample. Without
  confirmed vision, a surviving record is `investigate`, never a live mutable
  target reference. `translate(dx,dz)` is explicit coordinate rebasing, not
  movement or a new observation. No saved-game storage or global memory.
- `createPerceptionScheduler({budget})` chooses fixed-tick sample slots by
  deadline and stable ID, reserving regular capacity under urgent load.
  Accepted damage/encounter facts enter memory immediately even if vision
  needs to wait. Decisions never wait for audio playback. Actor removal
  discards its brain; scheduler retains counters only, not actor references.
- `agentIntent(observation, facts)` returns pure action, copied goal, reason;
  a committed host action takes precedence. Remembered instead of seen
  targets cannot start attacks. Host is still sole authority on eligible
  ranges, damage, telegraphs, mission, spells, physics and navigation.

## Pilots
Divina's ordinary guarda/arauto use this contract. Damage adapter uses the
existing authoritative combat callback; when a source is hidden, it records
the impact position rather than the current hidden player's coordinates.
Reinforcement and bridge activation submit one explicit encounter alert;
the bridge rebase translates memory with existing physical coordinates.
Common beasts and guardian duels stay on their existing state machines.
Titanic's nine swimmers share the same memory/scheduler and intent, using the
existing maritime visibility (unobstructed all-around) and boat-noise rules;
rescue transfer, hull clearance and drift remain game-owned. No new sound,
UI, equipment, stats, saves, model assets or external data are introduced.

## Evaluation
`node tools/benchmark-npc-memory.mjs` compares legacy vs new actual shared
visibility with an identical obstacle/target trace (20/100/500 agents,
660 fixed ticks; median of three warmed p50/p95). Raycasts and grants are
observed counters; p95 is CPU-only on the running machine, not frame rate.
The unchanged optional Recast/Detour path planner is exercised with real
native geometry and budget 4 queries/tick; route/fallback counters are
reported separately, not attributed as new AI speed. A hard global budget
can defer sensing at dense loads; never suppress urgent authoritative
damage or committed attack timing. No promise that every scene is faster.

Acceptance: copied/competing/expired stimuli, hidden impact and reacquisition,
deterministic fairness, before/after guard/herald and survivor movement,
native Chrome fixtures, full game tests and builds. Deliberately deferred:
spatial actor-neighbor indexing, tactical group strategies, Studio sensory
visualization, and boss/beast migration. Existing engine navigation remains
the only optional pathfinder.
