import { Game } from '../../src/jogo.js'
import { fresh } from '../../src/memoria.js'
import { fixedStep } from '@travessia/engine'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { ground } from '../../src/mundo.js'
await prepareCharacters()

// Record only data. No Game, actions, damage or physics in the HTML bundle.
const xyz = ({ x, y, z }) => ({ x, y, z })
function pose(actor) {
  return Object.fromEntries(
    Object.entries(actor).filter(([, v]) => v === null || ['number', 'string', 'boolean'].includes(typeof v)),
  )
}
export function record(
  kind,
  { rank = 1, hold = true, observe, denied = false, interrupt = false, frames = 120 } = {},
) {
  const tape = [],
    events = [],
    history = []
  let game,
    casts = 0
  const emit = (type, e) => {
    if (type === 'cast') casts++
    if (type === 'nova') events.push({ type, ...e })
    if (type === 'sparks') {
      const at = e.contact?.target ?? e.at
      const hit = !!at.from && at.vy !== undefined
      const y = hit ? at.y : ground(game.field, at.x, at.z) + (at.y || 0) + (at.boss ? 2 : 1)
      events.push({
        type,
        kind: e.kind,
        n: e.n,
        hit,
        source: { ...xyz(at), boss: at.boss, ...(hit ? { from: true, vy: at.vy } : {}) },
        point: { ...xyz(at), y },
      })
    }
  }
  game = new Game({ ...fresh('VFX', true), seeds: { 0: 234890 }, gifts: { ranks: { [kind]: rank } } }, emit)
  try {
    const g = game,
      p = g.p
    g.obstacles = []
    g.mobs = []
    g.friends = []
    const m = g.enemy('guarda', p.x + 0.2, p.z - (kind === 'fire' ? 10 : 5), 99)
    Object.assign(m, { hp: 500, max: 500, stun: 6, wait: 9, nextPower: g.time + 20 })
    g.mobs.push(m)
    g.equip(kind)
    p.yaw = 0
    p.pitch = -0.04
    if (denied) p.mana = 0
    if (!hold) g.action('primary')
    for (let i = 1; i <= frames; i++) {
      g.tick(fixedStep, { secondary: hold && i <= 51 && (!interrupt || i < 34) })
      const frame = {
        p: pose(p),
        m: pose(m),
        time: g.time,
        aim: g.effectiveAim(),
        eyes: [g.eye(p), g.eye(m)],
        shots: g.shots.map((s) => ({ ...pose(s), owner: s.from === p })),
        links: g.links.filter(Boolean).map((l) => ({ ...pose(l), origin: l.origin && xyz(l.origin) })),
        events: events.splice(0),
        casts,
      }
      observe?.(frame)
      tape.push(frame)
      history.push(
        JSON.stringify({
          frame,
          cd: [...g.book.cooldowns],
          book: g.book.profile,
          data: g.data,
          impacts: g.playerImpacts,
          shot: g.shots.map(pose),
          actor: pose(m),
          player: pose(p),
        }),
      )
    }
    return { tape, history }
  } finally {
    game.disposeMotion()
  }
}
