const ice = [
  [-41, 9, 5],
  [7, 10, 4.3],
  [18, 40, 4.8],
  [-52, 55, 6],
  [-76, 28, 3.5],
  [-12, -1, 2.7],
  [79, -24, 18],
  [-107, -42, 13],
  [90, 50, 11],
  [-18, 88, 3],
  [19, -89, 12],
  [-91, 90, 8],
  [59, 22, 4],
  [-111, 14, 7],
]
export const stations = [
  [-18, 34, 'Alice'],
  [-20.5, 32.5, 'Tomás'],
  [-16, 31, 'Clara'],
  [39, -3, 'Rosa'],
  [42, -4, 'Hugo'],
  [-67, -3, 'Elias'],
  [-64, -4, 'Eva'],
  [-68, -6, 'Otto'],
  [-65, -7, 'Irene'],
]

export const schema = {
  names: Object.fromEntries(stations.map((p, i) => ['s' + i, p[2]])),
  markers: [
    { x: 0, z: 72, name: 'Partida' },
    { x: -17, z: -29, name: 'Titanic' },
    { x: -96, z: 57, name: 'Apoio' },
  ],
  hint: 'A seed controla as frentes de clima. Mova as nove pessoas e os icebergs no oceano.',
  game: 'titanic',
  name: 'Titanic',
  x: 120,
  z: 100,
  objective: 'person',
  setting: { key: 'duration', label: 'Tempo de resgate (s)', min: 120, max: 600 },
  assets: {
    person: { name: 'Náufrago', min: 1, max: 1, color: '#ffb574', fixed: true },
    ice: { name: 'Iceberg', min: 2, max: 18, color: '#85d8fc' },
  },
  initial() {
    return {
      game: this.game,
      title: 'Sinais no Atlântico',
      version: 1,
      terrain: { seed: 1912, weather: 'auto' },
      mission: { first: 's0', duration: 240 },
      entities: [
        ...stations.map(([x, z], i) => ({ id: 's' + i, kind: 'person', x, z, size: 1 })),
        ...ice.map(([x, z, size], i) => ({ id: 'i' + i, kind: 'ice', x, z, size })),
      ],
    }
  },
  validate(d, check) {
    const people = d.entities.filter((e) => e.kind === 'person'),
      bergs = d.entities.filter((e) => e.kind === 'ice')
    check(
      people.length === stations.length &&
        stations.every((_, i) => people.some((p) => p.id === 's' + i)),
      'Preserve as nove pessoas',
    )
    check(bergs.length > 0, 'Adicione um iceberg')
    for (const e of d.entities) {
      check(
        Math.hypot(e.x, e.z - 72) > e.size + 4 && Math.hypot(e.x + 96, e.z - 57) > e.size + 6,
        'Libere a partida e o navio de apoio',
      )
      check(
        Math.hypot(Math.max(0, Math.abs(e.x + 17) - 66), e.z + 29) > 9 + e.size,
        'Afaste o objeto do casco',
      )
      for (const p of people)
        if (e !== p)
          check(Math.hypot(e.x - p.x, e.z - p.z) > e.size + 1, 'Deixe espaço para o resgate')
    }
  },
}
