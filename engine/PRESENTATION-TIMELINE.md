# Presentation timeline (#135)

`PresentationDirector` extends the existing bounded `TimedSequence` instead
of introducing another clock or simulation. Hosts queue a value, begin with
monotonic RAF time and return false from fixed-step preparation while
blocked. `frame(now,{visible:false})` resets the timestamp so hidden time
cannot produce catch-up. Validated scalar curve keys declare times/values and linear or smooth interpolation. The configured per-sample clamp remains independent
of physics. The final frame is rendered before `complete` restores state.
Explicit `skip` does not consume future markers; `cancel` discards all queued
work. `takeMarker(id)` returns each reached registered marker once, without
executing game code. Game-owned ports still validate and commit effects.

Divina defines lift/land/release times and 1P gestures as existing data.
The two displacement boundaries and one purchased/earned release stay in
Game authority; no XP, mana, damage or camera ownership moves into the engine.
The host cancels on focus loss and uses generic physical-release latch and
neutral-axis gate for keyboard/mouse/pad. Existing normal pause is separate.

Studio selects an existing native authored clip for temporary preview (not
changing the NPC's configured document action), freezes world steps and
simulation accumulator, samples a midpoint marker with no gameplay execution,
restores exact bone transforms/mixer ownership, and restores previous
play/pause state. Escape cancels; physical key release is required before
rearming editor shortcuts. No additional character asset, story or saved data.
