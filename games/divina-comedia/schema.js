const fixed = (name, color) => ({ name, color, min: 1, max: 1 })
export const schema = {
  markers: [
    { x: 0, z: 43, name: 'Início' },
    { x: 0, z: -43, name: 'Saída' },
  ],
  hint: 'A seed gera o relevo. Faróis e estrela no rio vão para a margem. Na ordem livre, vale o farol mais próximo.',
  game: 'divina-comedia',
  name: 'Divina Comédia',
  x: 52,
  z: 52,
  objective: 'item',
  setting: {
    key: 'ordered',
    label: 'Ordem dos faróis',
    min: 0,
    max: 1,
    options: ['Livre', 'Sequencial'],
  },
  assets: {
    item: fixed('Farol', '#f6ca76'),
    star: fixed('Estrela', '#d2bcff'),
    torch: fixed('Tocha', '#ff895e'),
    rock: { name: 'Rocha', min: 0.5, max: 2, color: '#9ba9b3' },
  },
  initial() {
    return {
      game: this.game,
      title: 'Selva Escura',
      version: 1,
      terrain: { seed: 234890, weather: 'auto' },
      mission: { first: 'f1', ordered: 1 },
      entities: [
        ['f1', 'item', -6, 29],
        ['f2', 'item', 8, 3],
        ['f3', 'item', -6, -27],
        ['luz', 'star', 39, -18],
        ['chama', 'torch', 14, -19],
      ].map(([id, kind, x, z]) => ({ id, kind, x, z, size: 1 })),
    }
  },
  validate(d, check) {
    const count = (k) => d.entities.filter((e) => e.kind === k).length
    check(count('star') === 1, 'A Selva precisa de uma estrela')
    check(count('item') >= 2 && count('item') <= 8, 'Use de dois a oito faróis')
    for (const e of d.entities) {
      check(
        Math.hypot(e.x, e.z - 43) > 4 && Math.hypot(e.x, e.z + 43) > 4,
        'Libere a entrada e a saída',
      )
      for (const p of d.entities)
        if (e !== p) check(Math.hypot(e.x - p.x, e.z - p.z) > e.size + p.size, 'Separe os objetos')
    }
  },
}
