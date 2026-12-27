import { Voyage } from '../../games/titanic/src/voyage.js'
import { Sea } from '../../games/titanic/src/sea.js'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { angle, turn, dist, clamp, fixedStep } from '@travessia/engine'
const $ = (s) => document.querySelector(s)
async function init() {
  await prepareCharacters()
  const games = [new Voyage(), new Voyage(false, { contextual: true })]
  const target = games[0].target
  const seas = games.map((g, i) => new Sea(document.querySelectorAll('canvas')[i], g))
  await Promise.all(seas.map((s) => s.loaded))
  for (const s of seas) s.display.resize()
  let tick = 0
  window.next = (n) => {
    const [g, b] = games
    const p = b.survivors.find((p) => p.name === target.name)
    for (let i = 0; i < n; i++) {
      const error = turn(g.boat.yaw, angle(g.boat, target)),
        stop = dist(g.boat, target) < 4.6
      const input = {
        helm: stop ? 0 : clamp(error * 2, -1, 1),
        power: Math.abs(error) < 0.27 && !stop ? 1 : 0,
        brake: stop || Math.abs(error) > 0.44,
        assist: true,
      }
      for (const h of games) h.tick(fixedStep, input)
      tick++
      const facts = (h) =>
        JSON.stringify([
          h.boat,
          h.people,
          h.integrity,
          h.survivors.map((p) => [p.x, p.z, p.yaw, p.seat, p.boarded, p.senses]),
        ])
      if (facts(b) !== facts(g)) throw Error('diverged at ' + tick)
    }
    const camera = seas.map((sea, i) => {
      sea.draw(games[i], games[i].time, false, { pitch: 0, yaw: 0 }, false)
      return sea.display.cam.matrixWorld.toArray()
    })
    if (JSON.stringify(camera[0]) !== JSON.stringify(camera[1])) throw Error('camera')
    const kind = p.response?.inspect().intent.kind ?? 'aboard'
    const speed = g.boat.speed
    const distance = dist(g.boat, target)
    $('#tick').textContent = 'Tick ' + tick + '   /   Lancha a ' + speed.toFixed(2).replace('.', ',') + ' m/s'
    $('#action').textContent = {
      retreat: 'Recuar · casco rápido',
      follow: 'Aproximar · casco lento',
      wait: tick < 300 ? 'Aguardar · fora do alcance' : 'Aguardar · reboque em curso',
      aboard: 'Resgate confirmado',
    }[kind]
    $('#result').textContent =
      'Posição e câmera idênticas   /   Distância de Alice à lancha  ' +
      distance.toFixed(2).replace('.', ',') +
      ' m'
    return {
      tick,
      kind,
      speed,
      distance,
      camera: camera[0],
      position: [p.x, p.z, p.yaw],
      boat: [g.boat.x, g.boat.z, g.boat.yaw],
      people: g.people,
    }
  }
}
init().catch((e) => {
  console.error(e.stack)
  window.error = e.message
})
