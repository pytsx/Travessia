# Continuous scene transition session (#137)

The existing `continuousScenes` and `sceneTaskQueue` remain the streaming
and frame-budget mechanisms. A visit creates one `sceneTransitionSession`
to coordinate their lifecycle, stable coordinate frame, checkpoint port
and bounded resource leases. No second renderer, simulation clock, save
format or terrain system is introduced.

- `prepare(hostPreflight)` seals a staged visit only when its authored
  resource preparation completed. Existing budgeted preparation may span
  frames before that seal. `activate(hostOperation)` opens the visit once;
  it cannot activate prematurely or twice.
- `local(global)` / `global(local)` use the same immutable XYZ origin;
  `rebase(next, apply)` supplies the exact previous-minus-next offset and
  updates the origin atomically at the host's safe frame. The host updates
  actors, camera, render, physics, atmosphere and audio as one operation.
- `commit(hostOperation)` consumes arrival exactly once. Preflight,
  rollback of host edits, authorized passage and save policy stay with the
  game. A thrown operation fails closed, marks the visit aborted and
  invokes the rollback port after releasing streamed leases. Restart means
  creating a fresh session with the game's validated checkpoint. No
  partially committed action is retried by the engine.
- Checkpoint read/write clone plain data through host ports: the engine
  doesn't choose what to serialize, when to save or what grants to apply.
- `retain(owner, resources)` counts stable resource identity (with bounded
  owner/resource capacity); only the first acquisition and final release
  call host ports. Stale asynchronous preparation is released by the
  existing stream; dispose/abort are idempotent. The host owns the actual
  Three/Rapier resources and can retain an editor/world reference beyond a
  particular segment's lease.

## Divina

The seven campaign links are unchanged in layout, collision, enemies,
fog, camera, sound and story. The existing staging generator seals the
session at handoff; its real gate entry/arrival are the activate/commit
operations. The session supplies rebase offset and checkpoint copy/ports.
The existing `sharedResources` mesh/material retention and asynchronous
release jobs remain, with chunk roots explicitly leased during streaming.
A normal pre-entry retry preserves the prepared render world, while a
failed host transaction invalidates it for rebuild through the existing
cleanup path. Save data remains the authored existing validated bridge
checkpoint; no additional state is persisted.

## Studio

The optional **Prévia de segmentos contínuos** in Play divides the
authored world along Z=0 into two bounded regions. Static objects are
assigned from their authored position. Dynamic bodies, seam-adjacent
objects and GLBs are conservatively shared across both leases. The same
viewport activates/releases roots, never recreates them or the environment.
The same native Rapier simulation/colliders are deliberately retained in
this bounded laboratory (at most 120 objects), even when an exclusive
render root is hidden. The camera/player preserve their global frame and
world identity. Leaving Play releases leases and restores visibility in
the editor; undo/export/save contents and ordinary Play remain unchanged.
This is a real segment-preview capability, not a claim of infinite terrain
streaming or an FPS improvement. Explicit terrain streaming remains in the
real Divina campaign.

Browser proofs cross both ways through actual player controls, verify
shared roots and body position, camera attachment, release/restoration,
fresh Play and unchanged authored save. The existing bridge harness
continues to validate actual physical arrival with no loading/teleport.
