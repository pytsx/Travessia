import { vfxHands } from '@travessia/engine/vfx'
import { handInteractionPhase } from '@travessia/engine/spell-hands'
import { spellPresentation, spellActionHands } from '../../src/spell-presentation.js'
import { masteryVisualScale } from '../../src/gifts.js'
import { spellState } from '../../src/spell-state.js'

// Consumer for a recorded actor and a single accepted launch. No game port.
export function adapter({ world, hands, plans, hero, vm, camera, height }) {
  const slots = (root) => ({
    l: root.getObjectByName('Chama'),
    r: root.getObjectByName('Chama suporte'),
    primary: spellActionHands().magic,
  })
  const eye = vfxHands({ ...slots(vm.root), fromCamera: vm.camera, toCamera: camera })
  const body = vfxHands(slots(hero))
  let charge, flight, shield, last, pass
  const values = {}
  function reset() {
    charge = flight = shield = last = 0
    pass = null
  }
  reset()
  return {
    reset,
    sample(frame, tick) {
      if (tick <= last) return
      last = tick
      const { p, shots, links, events, time } = frame,
        shot = shots.find((s) => s.owner)
      const profile = spellPresentation(...spellState(p))
      const state = handInteractionPhase({
        magic: true,
        handInteraction: profile,
        charge: p.charge,
        casting: p.cast > 0,
        castPhase: p.cast > 0 ? 1 - p.cast / p.castDuration : 0,
        heavy: p.heavy,
      })
      const rig = vm.active ? eye : body
      const next = vm.active ? hands : world
      if (pass && pass !== next) {
        pass.stop(charge)
        charge = 0
      }
      pass = next
      rig.update(state, shot, shot ? 3.5 - shot.life : 0)
      const sockets = rig.sockets
      Object.assign(values, {
        charge: p.charge || 0,
        phase: state?.phase ?? 0,
        gain: state?.gain ?? 1,
        heavy: Number(!!shot?.heavy),
        level: masteryVisualScale(shot?.rank ?? p.equippedRank, shot?.sublevel ?? p.equippedSublevel),
      })
      if (p.charge > 0) {
        if (!charge) charge = pass.play(plans.charge, { sockets, values })
      } else if (charge) {
        pass.stop(charge)
        charge = 0
      }
      if (shot && plans.flight) {
        if (!flight) flight = world.play(plans.flight, { sockets, values })
      } else if (flight) {
        world.stop(flight)
        flight = 0
      }
      let terminal = false
      for (const e of events) {
        if (e.type === 'nova' && plans.wave)
          world.play(plans.wave, { position: { x: e.x, y: height(e.x, e.z), z: e.z } })
        if (e.type !== 'sparks') continue
        if (e.hit) {
          if (!terminal)
            world.play(plans.impact, {
              position: e.point,
              sockets: { ground: { ...e.point, y: height(e.point.x, e.point.z) + 0.018 } },
            })
          terminal = true
        } else if (e.n >= 28) world.play(plans.burst, { position: e.point })
      }
      if (plans.link)
        for (const link of links)
          if (link.until > time)
            world.play(plans.link, {
              event: 'link-' + link.targetId + '-' + link.until,
              sockets: { projected: sockets.projected, target: link },
            })
      if (plans.shield && p.wardUntil > time && !shield)
        shield = world.play(plans.shield, { position: { x: p.x, y: frame.eyes[0] - 1.01, z: p.z } })
    },
  }
}
