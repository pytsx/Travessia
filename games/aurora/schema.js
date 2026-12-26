import { gameSpec } from './game.js'

const { world, quests } = gameSpec
const { cell, edge } = world.districts
const lane = x => Math.abs(x - Math.round(x / cell) * cell) < edge - 2
export const schema = {
  game: gameSpec.id, name: 'Aurora',
  x: world.size[0] / 2 - 10, z: world.size[1] / 2 - 10,
  names: { deliver: 'Entrega', pursue: 'Perseguição', rescue: 'Resgate' },
  markers: [{ ...gameSpec.rules.start, name: 'Partida' }, { ...gameSpec.rules.hospital, name: 'Hospital' }],
  hint: 'Use ruas a cada 100 m em X ou Z. A perseguição começa na avenida X = 3, entre Z = −203 e 3.',
  objective: 'goal',
  setting: { key: 'traffic', label: 'Trânsito', min: 0, max: 2, options: ['Leve', 'Normal', 'Intenso'] },
  assets: { goal: { name: 'Destino', min: 1, max: 1, color: '#ffbd70', fixed: true } },
  initial() {
    return {
      version: 1, game: this.game, title: 'Aurora',
      terrain: { seed: world.seed, weather: world.weather },
      mission: { first: quests[0].id, traffic: 0 },
      entities: quests.map(({ id, x, z }) => ({ id, x, z, size: 1, kind: 'goal' })),
    }
  },
  validate(doc, check) {
    const byId = new Map(doc.entities.map(e => [e.id, e]))
    check(byId.size === quests.length && quests.every(q => byId.has(q.id)), 'Preserve os três destinos.')
    for (const e of doc.entities) check(lane(e.x) || lane(e.z), 'Posicione o destino em uma rua.')
    const start = byId.get('pursue')
    check(start.x === 3 && start.z >= -203 && start.z <= 3, 'Mantenha a perseguição na rota da avenida X = 3.')
  },
}
