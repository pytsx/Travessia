# Mounted weapon and accepted contact presentation

The old game-owned trail recorded ten render-frame blade samples at strike
phase .22–.75, emitted two outer and six inner streaks, and discarded history
on projection change or a discontinuity. The new authored graph
`vfx/sword-trail.json` supplies those eight moving trails to the public
`compileVfx/createVfx` factory. Anchors bind the actual native blade points
(0,1.04,0) and (0,.5,0), interpolated by the existing graph. No resampled
attack animation or visual hit volume. World and 1P overlay use the same
recipe, separate coordinate spaces and bounded slots; changing view cannot
draw a line between them. Sampling consumes the existing Game clock only;
duplicate renders do not emit particles. On equip/cancel/stop, local state
is released or fades. World rebase shifts only world-space samples.

The contact gate in `beginToolSweep` already returns a native sampled-sphere
centre at the actual TOI. The host now forwards that witness to the existing
`combatEffects` envelope creation. Its `pointKind: sweep-center` explicitly
does not claim a triangle surface witness. It is immutable and the **same
contact object** reaches effect event, damage owner and renderer. Optional
invalid metadata is ignored without changing hit acceptance, damage or
timing. Wall/no-target cases produce no accepted target feedback. An
accepted sword contact plays one authored ten-spark recipe at that point
(`vfx/sword-contact.json`), not a target-centre estimate. This does not
change the old death burst, spell sparks, guard effects or projectile
presentation; those require their own accepted-event adapters.

The old player blood event (`playerBlood`) already expresses actual accepted
HP loss, source-facing direction and exact projectile intersection where
available. It is consumed by `vfx/contact-blood.json`: bounded 1–10 alpha
droplets, seeded cone, same outward orientation and gravity, short fade,
without global random state. Reduced-motion suppresses and clears blood,
not the existing wound UI or authoritative camera. The dedicated alpha
pool replaces the old blood batch and retains its measurable count.
No fabricated contact, damage, cost, cooldown, aim or HP assignment in
the presenter.

Focused CPU evidence: actual Game + native Cast, fresh identical seed per
case, two authored variants × first/third × open/wall. Exact native contact
times both views: diagonal .17279598265886306 s, low .17902135948340098 s.
Exact native points equal across camera; 34 HP once, wall 0, no change to
positions, HP, clock or blade count during feedback sampling. Blade anchor
world/overlay exactly equal to native mounted mesh (zero measured error),
peak 66 segments and zero drops. Direct resolver proof preserves envelope
identity, native witness immutability, dedup and accepted damage even when
optional metadata is invalid. Unit tests cover camera switch, world
rebase, duplicate-frame suppression, blood count/reduced motion,
disposal and non-sword fallback. Native browser pixels and full combined
adoption regressions remain release gates.
