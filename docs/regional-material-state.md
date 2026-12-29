# Optional regional material state (v1)

This engine capability retains soil moisture and explicit thermal energy.
It does **not** implement another weather controller, fluid simulator,
renderer, terrain editing pass, friction/traction change, ignition,
combustion, evaporation, or VFX. The normal Divina campaign enables the optional ports; Studio and other hosts remain opt-in.
The existing spatial climate, material response and physical-stimulus
ports remain authoritative.

## Regional moisture

Import `createRegionalMaterialState`, `regionalClimateSource` and
`regionalMaterialCell` from `@travessia/engine/regional-material-state`.
One canonical 10 m × 10 m half-open global lattice uses cell index
`floor(globalMetres / 10)`; cell centers are `(index + .5) * 10` in
metres. Negative coordinates and chapter offsets use the same lattice.
A resident footprint is `{minX,maxX,minZ,maxZ}` in global metres. The
host submits the **union of actual active world footprints**, including
both sides of a bridge; never camera/player radius or render visibility.

The source adapter uses the **existing** `spatialClimate.sampleAt` facade.
Its authoritative weather clock/envelope is shared for any aligned
neighboring meteorology grids, and global cell centers are converted to
each grid's local coordinates. The host must advance the existing climate
and each participating adjacent field to the same world tick first.
Covering grid is selected by nearest origin, with stable numerical tie
break; ambiguous origin or stale/uncovered source fails rather than
clamping to an edge. No second weather field is created.

Call `store.step(absoluteSimulationTick, footprints, source)` after
climate and before physical receivers. Every fixed 60 Hz tick is accepted
as input, but actual sampling occurs only every 15 ticks (0.25 s).
Footprints are deduplicated and sorted; each active cell samples the
weather once. Duplicate/stale/no-port/not-due calls cannot change state.
`store.moistureAt(globalX,globalZ)` is a read-only normalized 0–1 sample
of the containing **resident** cell, or undefined outside it. The host
can use its existing material default when undefined. Queries do not
admit, update, restore or evict state.

Moisture relaxes analytically toward a bounded target based on normalized
rain and humidity. The normalized climate temperature modifies drying
rate only; it is not a thermodynamic temperature. Rates are prototype
authored constants, not calibrated hydrology. No water mass or hydraulic
conductivity is claimed. The existing material resolver already accepts
an optional `local.moisture`; this capability does not change its
formulas, physics collision, mesh generation or absent-port behavior.

A maximum of 1,024 resident cells and 2,048 retained cells bounds work
and memory (configurably lower). At most eight footprints are accepted;
oversized requests are rejected before any mutation. A retained but
dormant cell relaxes analytically with the **current** sampled weather
across elapsed ticks when it becomes resident again; this approximation
does not reconstruct weather while the cell was absent. Oldest dormant
cells are deterministically evicted when retention reaches the configured
limit. A new/evicted cell begins at the authored initial moisture and
updates for one quarter second, not fabricated history.

`checkpoint()` returns version 1, the last updated absolute tick,
compact sorted `[ix, iz, moisture, tick]` rows and active keys. Ascertain
the originating campaign/save identity and unchanged authored limits
before restoring in the host. `restore(undefined/null)` is an absent old
save port and leaves state untouched; other invalid checkpoint data
throws before replacing anything. A weather failure likewise leaves the
previous checkpoint intact (no partially updated prefix).

## Explicit thermal receiver

Import `thermalMaterialProfile` and `createThermalMaterialState` from
`@travessia/engine/thermal-material-state`. Opt-in receiver recipe:

- Version 1; either authored `heatCapacityJPerK` or actual physical
  `massKg` × authored `specificHeatJPerKgK`; never visual scale inferred
  as mass. Capacity and maximum energy are bounded and finite.
- Positive authored `coolingHalfLifeSeconds` and `maxRiseK`; the maximum
  stored energy is capacity × maximum rise K.
- Optional `rainCooling` (0–4) and `windCooling` (0–3) dimensionless
  cooling multipliers, default zero.

Register an authoritative stable receiver ID and recipe. It begins with
zero stored heat above a material reference. `temperatureRiseK` is
stored joules / heat capacity; it is **not** an absolute ambient Kelvin,
and normalized meteorological temperature is never interpreted as Kelvin.
The caller must own each receiver's actual thermal profile and target
admission (no second raycast).

Call `advance(absoluteTick, optionalClimateSource)` before admitting
physical packets at every fixed tick. Quarter boundaries cool analytically
with the previously held rate, then sample current normalized rain/wind
for the following interval. The optional source has the same absolute
`tick` and `sampleAtReceiver(id,out)` locally obtained from the existing
climate source at each receiver's authoritative position. No source or
zero coefficients means scale 1. Weather never creates heat; delayed
ticks use the last known rate, not fabricated historical weather. Exact
contact tick cooling avoids applying cooling to a packet before it arrived.

`receive(id, physicalStimulus)` accepts only the canonical explicit
`mode:"thermal"` / `heatJ` packet at the current fixed tick. Mechanical
impact energy is not duplicated as heat. Duration does not multiply the
finite joules packet. One committed source/event key heats at most one
receiver; a host splitting energy across targets must issue separately
budgeted, unique event IDs. A successful receipt balances input energy
with retained/rejected joules and previous stored energy with cooling:
`storedBeforeJ + inputJ ≈ storedAfterJ + dissipatedJ + rejectedJ` (only
floating-point rounding tolerance). Capacity overflow is rejected,
not silently dissipated. Denied/replayed events never alter state.
Cooling only removes stored energy; no ignition or automatic thermal
damage is invented.

The store is bounded at 128 registered receivers and 4,096 accepted
receipt identities, configurable lower. Receipt identities never evict
to make a replay possible. Snapshot stores version, absolute tick, sorted
receiver recipe/energy/update/cooling rate and sorted seen keys. Invalid
checkpoint/partial weather sample is rejected atomically, and old saves
without the capability need no migration. The host owns receiver
lifetime and any response to stored heat, including visual effects.

## Proof scope

Deterministic CPU tests cover actual spatial climate overlap and different
observers; bounded update/read/retention policy; dry/wet soil passed to
the existing material resolver; checkpoint and failure atomicity; and
explicit thermal joule/temperature-rise conservation, cooling, replay
and quotas. No actual temperature calibration is claimed.

## Normal Divina binding

The normal campaign installs one live coordinator and samples the nearest covering actual climate facade, including its own forcing envelope (not the source facade applied to every grid). Raw-field adapters retain the explicit upstream owner. Staged bridge destinations cannot mutate the live store; on actual activation both regional footprints and corridor are deduplicated, and arrival adopts that same store. The existing save hook persists both source and destination object states and versioned compact cell/heat sidecar; malformed sidecars do not prevent opening a classic save or get overwritten. Moisture advances after actual spatial climate on absolute 15-tick boundaries. Footfall soil/mud, crate ignition and rain extinguishing read local state; the normal procedural ground optionally projects the exact same committed cells through the existing PBR wetness response (see engine/TERRAIN-MOISTURE.md). Legacy/nonspatial surfaces retain scalar wetness. Authored .12 baseline covers a not-yet-admitted local cell without using camera wetness. Weather outside the actual field is unavailable; dormant heat cools at the neutral authored rate.

Brasa supplies a separate explicitly authored instant heat packet (600 J tap, 2,400 J hold); these are gameplay tuning, not inferred from mechanical work or visual size. Receipt target is actual committed crate identity; no hits, reflections, expiry, other targets or unsupported duration receive heat. Authored crate heat capacity 120 J/K, 80 K max rise, 12 s cooling half-life, rain/wind multipliers 4/1 are bounded gameplay tuning, not wood data. Existing accepted ignition behavior and graphics are reused, no ambient fire spread. Smoke samples actual world anchor wind direction for birth lift, with fixed vertical buoyancy and no contradictory horizontal acceleration; legacy smoke recipe remains unchanged.

The extracted Selva24 editable preview deliberately uses its existing scalar climate and environment wetness clock. A trusted SDF receiver callback samples that actual uniform wetness once per contact (not a client request field); the optional absent port preserves old response and ledger exactly. This is not regional preview weather, nor editable terrain in the ordinary heightfield campaign. Soil moisture changes the existing material onset/work budget, never remeshes by itself and does not override native friction. A mixed-material edit and transport still use existing restrictions. No new renderer or pass. The optional regional ground projection samples one compact texture in the existing shader.

