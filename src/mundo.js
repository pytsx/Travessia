export const names = ['Virgílio', 'Beatriz', 'Caronte', 'Francesca', 'Bernardo', 'O Eco']
export const acts = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
export const regions = [
  {
    name: 'Selva Escura',
    cantica: 'Inferno',
    verse: 'I – II',
    sky: 0,
    guide: 0,
    scene: ['v0', 'v1'],
    lore: 'Uma loba, um leão e uma onça fecham a subida. O poeta enviado por Beatriz conhece outra via.',
    objective: 'Vença as três feras',
    spawns: [
      ['onça', -2, 4],
      ['leão', 5, -4],
      ['loba', -4, -11],
    ],
    items: [],
    exit: 'Descer ao Aqueronte',
  },
  {
    name: 'Aqueronte',
    cantica: 'Inferno',
    verse: 'III',
    sky: 1,
    guide: 0,
    scene: ['v2', 'v3'],
    stranger: [2, 0, -13],
    lore: 'Dois passageiros atenderam pelo seu nome. Caronte se recusa a levar um vivo antes de saber quem respondeu primeiro.',
    objective: 'Rompa os lacres do cais',
    items: [
      [-6, 8],
      [7, 0],
      [-4, -9],
    ],
    action: 'Romper o lacre',
    talk: 2,
    spawns: [
      ['guarda', -4, 4],
      ['arauto', 5, -5],
      ['guarda', -6, -11],
    ],
    exit: 'Embarcar com Caronte',
  },
  {
    name: 'O vendaval',
    cantica: 'Inferno',
    verse: 'V',
    sky: 1,
    guide: 0,
    scene: ['v4', 'v5'],
    stranger: [3, 0, -12],
    lore: 'Um livro, duas pessoas que liam juntas. A tempestade arrasta as palavras que Francesca ainda tenta dizer.',
    objective: 'Reúna as páginas no vento',
    items: [
      [8, 8],
      [-10, 2],
      [6, -7],
    ],
    action: 'Recolher a página',
    talk: 3,
    spawns: [
      ['arauto', 0, 0],
      ['guarda', 10, 2],
      ['arauto', -6, -8],
      ['loba', -8, 8],
    ],
    exit: 'Descer ao lago gelado',
  },
  {
    name: 'Cócito',
    cantica: 'Inferno',
    verse: 'XXXI – XXXIV',
    sky: 0,
    guide: 0,
    scene: ['v6', 'v7'],
    lore: 'As asas do prisioneiro congelam o lago. O carcereiro traz no elmo o som da sua própria voz.',
    objective: 'Vença o Carcereiro',
    items: [],
    spawns: [
      ['Carcereiro', 0, -6],
      ['guarda', -7, 4],
      ['guarda', 7, 4],
    ],
    exit: 'Atravessar o centro da Terra',
  },
  {
    name: 'As sete marcas',
    cantica: 'Purgatório',
    verse: 'IX – XXVII',
    sky: 2,
    guide: 0,
    scene: ['v8', 'v9'],
    lore: 'Virgílio viu de novo as estrelas. O caminho pesa sete vezes sobre a sua testa. A cada marca, escolha o que deixar para trás.',
    objective: 'Apague as sete marcas',
    items: [
      [-3, 13],
      [6, 9],
      [9, 4],
      [0, 0],
      [-8, -4],
      [-4, -9],
      [4, -13],
    ],
    action: 'Apagar a marca',
    spawns: [
      ['guarda', 4, 3],
      ['arauto', -5, -8],
      ['guarda', 6, -13],
    ],
    exit: 'Despedir-se de Virgílio',
  },
  {
    name: 'Jardim do Éden',
    cantica: 'Purgatório',
    verse: 'XXVIII – XXXIII',
    sky: 2,
    guide: 1,
    scene: ['b0', 'b1'],
    lore: 'Virgílio se foi. No jardim, duas fontes nascem da mesma água. O Lete apaga a memória da falta. O Eunoé recorda o bem.',
    objective: 'Beba do Lete',
    items: [
      [-9, 4],
      [9, -7],
    ],
    action: 'Beber da fonte',
    talk: 1,
    spawns: [],
    exit: 'Subir com Beatriz',
  },
  {
    name: 'As esferas',
    cantica: 'Paraíso',
    verse: 'I – XXIX',
    sky: 3,
    guide: 1,
    scene: ['b2', 'b3'],
    lore: 'Nas órbitas de luz, o Eco aprendeu a erguer a sua espada. Enfrente o hábito que o devolve a ele.',
    objective: 'Derrote o Eco',
    items: [],
    spawns: [
      ['Eco', 0, -6],
      ['arauto', -9, -4],
      ['arauto', 9, -4],
    ],
    exit: 'Entrar na rosa',
  },
  {
    name: 'Empíreo',
    cantica: 'Paraíso',
    verse: 'XXX – XXXIII',
    sky: 3,
    guide: 4,
    scene: ['b4', 'b5'],
    lore: 'Bernardo espera ao pé da rosa branca. Entre três círculos de luz, um rosto enfim responde pelo seu nome.',
    objective: 'Contemple os três círculos',
    items: [
      [-6, 5],
      [6, 1],
      [0, -9],
    ],
    action: 'Contemplar a luz',
    talk: 4,
    spawns: [],
    exit: 'Voltar às estrelas',
  },
]
export const marks = ['Orgulho', 'Inveja', 'Ira', 'Preguiça', 'Avareza', 'Gula', 'Luxúria']
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const angle = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
export const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const ground = (i, x, z) =>
  i === 4
    ? (20 - z) * 0.29
    : i === 0 || i === 5
      ? 0.38 * Math.sin(x * 0.39) * Math.sin(z * 0.32) + 0.2 * Math.cos(0.6 * x + 0.1 * z)
      : 0
export function random(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export const width = (i, z) =>
  i === 1
    ? Math.abs(z) < 3
      ? 10
      : 9
    : i === 4
      ? 12
      : i === 2 || i >= 6
        ? Math.sqrt(Math.max(0, 21.5 ** 2 - z * z))
        : 17.5
export const exit = { x: 0, z: -17.8 }
export function layout(i) {
  const rng = random(343 + i * 23),
    region = regions[i]
  const items = region.items.map(([x, z], id) => ({ x, z, id, kind: 'item' }))
  const obstacles = [],
    scenery = []
  const clear = [
    { x: stars[i][0], z: stars[i][1] },
    ...items,
    exit,
    { x: 0, z: 16 },
    ...region.spawns.map(([, x, z]) => ({ x, z })),
  ]
  function place(kind, x, z, r, h, solid = true) {
    const object = { kind, x, z, r, h, y: ground(i, x, z), spin: rng() * 6.28 }
    if (solid && clear.some((p) => dist(object, p) < r + 1.5)) return
    scenery.push(object)
    if (solid) obstacles.push(object)
  }
  if (i === 0 || i === 5) {
    for (let k = 0; k < 176; k++) {
      const z = rng() * 54 - 27,
        x = (3.8 + rng() * 22) * (k % 2 ? 1 : -1)
      if (Math.abs(x) < 10 && Math.abs(z) < 15 && rng() < 0.64) continue
      place(
        i === 0 ? 'tree' : 'cypress',
        x,
        z,
        0.22 + rng() * 0.46,
        5 + rng() * 10,
        Math.abs(x) < 18 && Math.abs(z) < 21,
      )
    }
    for (let k = 0; k < 24; k++)
      place(
        'rock',
        (5 + rng() * 12) * (k % 2 ? 1 : -1),
        rng() * 39 - 20,
        0.5 + rng() * 0.82,
        0.4 + rng() * 1.35,
      )
  }
  if (i === 3)
    for (let k = 0; k < 52; k++) {
      const x = (8 + rng() * 13) * (k % 2 ? 1 : -1)
      place('ice', x, rng() * 46 - 23, 0.4 + rng(), 1 + rng() * 6, Math.abs(x) < 17)
    }
  if ([1, 2, 4, 5, 6, 7].includes(i)) {
    for (let k = -2; k <= 2; k++)
      for (const s of [-1, 1]) {
        let x = (i === 1 ? 8.65 : i === 4 ? 11 : width(i, k * 7) - 1.24) * s,
          z = k * 7
        place('pillar', x, z, 0.77, (i === 2 || i === 4) && rng() < 0.43 ? 1.7 + rng() * 3 : 7.4)
      }
  }
  for (const z of [-15, 11, ...(i === 1 || i === 4 ? [4, -4] : [])])
    for (const s of [-1, 1]) place('torch', s * (z === -15 ? 3.4 : 4.5), z, 0.42, 1.95)
  for (const s of [-1, 1]) place('gate', s * 2.96, -18, 0.87, 7)
  return { items, obstacles, scenery }
}

// Circular footprints, swept substeps and tangential sliding along contact normals.
export function move(i, obstacles, b, dx, dz) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.22)),
    r = b.r
  for (let j = 0; j < steps; j++) {
    b.x += dx / steps
    b.z += dz / steps
    for (const o of obstacles) {
      if (Math.abs(b.x - o.x) > o.r + r || Math.abs(b.z - o.z) > o.r + r) continue
      const d = dist(b, o)
      if (d >= r + o.r) continue
      const overlap = r + o.r - d
      b.x += d ? ((b.x - o.x) * overlap) / d : overlap
      b.z += d ? ((b.z - o.z) * overlap) / d : 0
    }
    b.z = clamp(b.z, -20 + r, 20 - r)
    const edge = width(i, b.z) - r
    b.x = clamp(b.x, -edge, edge)
  }
}
export function blocked(obs, a, b, r = 0.06) {
  const x = b.x - a.x,
    z = b.z - a.z
  return obs.some((o) => {
    const t = clamp(((o.x - a.x) * x + (o.z - a.z) * z) / (x * x + z * z || 1), 0, 1)
    return (a.x + x * t - o.x) ** 2 + (a.z + z * t - o.z) ** 2 < (o.r + r) ** 2
  })
}

// A secondary route across all regions. Its progress survives repopulating free mode.
export const stars = [
  [10, -6, 'O primeiro passo', 'A leste, entre as árvores, procure a luz que não vem das tochas.'],
  [-6, -5, 'A moeda', 'Na margem oeste, as brasas escondem uma estrela.'],
  [-12, 8, 'O livro', 'Vá para oeste antes que o vento leve a primeira folha.'],
  [-6, 0, 'O degelo', 'O gelo azul guarda uma luz à esquerda do centro do lago.'],
  [-7, 6, 'A pedra', 'A oeste da segunda marca, ouça o silêncio da montanha.'],
  [11, 8, 'A lembrança', 'Procure a clareira a leste, antes das duas fontes.'],
  [-11, -8, 'O espelho', 'Passe pelo arauto do oeste e olhe para a última arcada.'],
  [13, 2, 'O regresso', 'Uma estrela repousa entre as colunas do leste.'],
]
