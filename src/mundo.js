import { limit, relief, newSeed } from './relevo.js'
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
    threats: ['onça', 'leão', 'loba'],
    objective: 'Acenda os três faróis',
    spawns: [
      ['onça', -2, 4],
      ['leão', 5, -4],
      ['loba', -4, -11],
    ],
    action: 'Acender o farol',
    items: [
      [-3, 12],
      [4, 1],
      [-3, -11],
    ],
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
    threats: ['guarda', 'arauto'],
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
    threats: ['arauto', 'loba', 'guarda'],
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
    threats: ['guarda', 'arauto'],
    boss: 'Carcereiro',
    objective: 'Quebre as três correntes',
    action: 'Quebrar a corrente',
    items: [
      [4, 11],
      [-5, -2],
      [3, -12],
    ],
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
    threats: ['guarda', 'loba', 'arauto'],
    ordered: true,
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
    threats: ['loba', 'onça'],
    ordered: true,
    prompts: ['Beba do Lete', 'Beba do Eunoé'],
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
    threats: ['arauto', 'guarda'],
    boss: 'Eco',
    objective: 'Sintonize as quatro esferas',
    action: 'Sintonizar a esfera',
    items: [
      [-4, 12],
      [4, 4],
      [-5, -4],
      [3, -12],
    ],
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
    threats: ['guarda', 'arauto'],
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
export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)
export const angle = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
export const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const ground = (field, x, z) => field.height?.(x, z) ?? 0
export function random(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export const exit = { x: 0, z: -43 }
export const start = 43
// Only the latest generation of each chapter stays resident. Dynamic state
// (items, star and actors) belongs to the new visit, never to the cache.
const maps = []
export function layout(i, seed = newSeed()) {
  let map = maps[i]
  if (map?.seed !== seed) map = maps[i] = generate(i, seed)
  return { ...map, items: map.items.map((o) => ({ ...o })), star: { ...map.star } }
}
function generate(i, seed) {
  const rng = random(seed ^ 0x37fa4123),
    field = relief(i, seed)
  const region = regions[i]
  const items = region.items.map(([x, z], id) => ({
    x: x * 2.05 + (rng() - 0.5) * 3,
    z: z * 2.44 + (rng() - 0.5) * 2,
    id,
    kind: 'item',
  }))
  // Keep quest locations on dry land, away from the two bridge ramps.
  for (const p of items) {
    if (field.bank(p.x, p.z) < 1.8)
      p.z = field.river(p.x) + (p.z >= field.river(p.x) ? 1 : -1) * (field.radius(p.x) + 2.6)
  }
  const spawns = region.spawns.map(([kind, x, z]) => [kind, x * 1.8, z * 2.2])
  const stranger = region.stranger?.map((v, k) => (k ? v * 2.42 : v))
  const star = {
    x: Math.sign(stars[i][0]) * (31 + rng() * 14),
    z: stars[i][1] * 2.6 + (rng() - 0.5) * 6,
    kind: 'star',
  }
  if (field.bank(star.x, star.z) < 2) star.z = field.river(star.x) + field.radius(star.x) + 4
  const obstacles = [],
    scenery = []
  if (i === 1) obstacles.push({ kind: 'boat', x: -14, z: field.river(-14), r: 1.9 })
  const anchors = [
    exit,
    { x: 0, z: start },
    { x: -1.45, z: start - 3.2 },
    ...items,
    ...spawns.map(([, x, z]) => ({ x, z })),
    star,
  ]
  if (stranger) anchors.push({ x: stranger[1], z: stranger[2] })
  function place(kind, x, z, r, h, solid = true) {
    const object = { kind, x, z, r, h, y: field.height(x, z), spin: rng() * 6.28 }
    if (
      kind !== 'gate' &&
      (anchors.some((p) => dist(object, p) < r + 2.4) ||
        field.bank(x, z) < r + 0.6 ||
        Math.abs(x) < r + 3.45 ||
        Math.abs(x - field.path(z)) < r + 2.15 ||
        obstacles.some((p) => dist(object, p) < p.r + r + 1.95))
    )
      return
    scenery.push(object)
    if (solid) obstacles.push(object)
  }
  for (const s of [-1, 1]) {
    place('gate', s * 2.96, exit.z, 0.87, 7)
    for (const z of [-38, -20, 7, 27, 38]) place('torch', s * 4.6, z, 0.42, 1.95)
  }
  if (i !== 0 && i !== 3) {
    for (let j = -4; j <= 4; j++)
      for (const s of [-1, 1]) {
        const z = j * 10,
          x = s * (26 + 5 * Math.sin(0.09 * z + (seed % 7)))
        place('pillar', x, z, 0.77, i < 5 && rng() < 0.42 ? 1.7 + rng() * 3 : 7.4)
      }
  }
  const forest = i === 0 || i === 5
  for (let k = 0; k < (forest ? 510 : 245); k++) {
    const x = rng() * 120 - 60,
      z = rng() * 120 - 60
    if (Math.abs(x) < 21 && Math.abs(z) < 38 && rng() < 0.84) continue
    const tree = forest && rng() < 0.75
    const kind = tree ? (i === 0 ? 'tree' : 'cypress') : i === 3 ? 'ice' : 'rock'
    const r = tree ? 0.25 + rng() * 0.54 : 0.45 + rng() * 1.55
    place(
      kind,
      x,
      z,
      r,
      tree ? 6 + rng() * 13 : (i === 3 ? 3.8 : 1.3) * r * (0.5 + rng()),
      Math.abs(x) < limit + 2 && Math.abs(z) < limit + 2,
    )
  }
  indexObstacles(obstacles)
  return { field, seed, items, obstacles, scenery, star, spawns, stranger }
}

// Expanded cells contain every candidate for a short segment starting
// inside them. Preserve insertion order for the sliding collision solver.
const index = new WeakMap()
function indexObstacles(obs) {
  const grid = (margin, size) => {
    const width = 128 / size
    const cells = Array.from({ length: width * width }, () => [])
    for (const o of obs) {
      const pad = o.r + margin
      for (
        let z = Math.max(0, Math.floor((o.z - pad + 64) / size));
        z <= Math.min(width - 1, Math.floor((o.z + pad + 64) / size));
        z++
      ) {
        for (
          let x = Math.max(0, Math.floor((o.x - pad + 64) / size));
          x <= Math.min(width - 1, Math.floor((o.x + pad + 64) / size));
          x++
        )
          cells[z * width + x].push(o)
      }
    }
    return cells
  }
  index.set(obs, [grid(1.5, 4), grid(5, 4), grid(16, 8)])
}
export function nearby(obs, p, r = 1.5) {
  const grids = index.get(obs)
  if (!grids || Math.abs(p.x) >= 64 || Math.abs(p.z) >= 64 || r > 16) return obs
  if (r > 5) return grids[2][Math.floor((p.z + 64) / 8) * 16 + Math.floor((p.x + 64) / 8)]
  return grids[r <= 1.5 ? 0 : 1][Math.floor((p.z + 64) / 4) * 32 + Math.floor((p.x + 64) / 4)]
}
// Circular footprints, swept substeps and tangential sliding along contact normals.
export function move(field, obstacles, b, dx, dz) {
  const steps = dx * dx + dz * dz <= 0.22 * 0.22 ? 1 : Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.22),
    r = b.r
  for (let j = 0; j < steps; j++) {
    b.x += dx / steps
    b.z += dz / steps
    for (const o of nearby(obstacles, b)) {
      if (Math.abs(b.x - o.x) > o.r + r || Math.abs(b.z - o.z) > o.r + r) continue
      const d = dist(b, o)
      if (d >= r + o.r) continue
      const overlap = r + o.r - d
      b.x += d ? ((b.x - o.x) * overlap) / d : overlap
      b.z += d ? ((b.z - o.z) * overlap) / d : 0
    }
    b.z = clamp(b.z, -limit + r, limit - r)
    const edge = limit - r
    b.x = clamp(b.x, -edge, edge)
  }
}
export function blocked(obs, a, b, r = 0.06) {
  const x = b.x - a.x,
    z = b.z - a.z
  const candidates = nearby(obs, a, Math.max(Math.abs(x), Math.abs(z)) + r)
  const denom = x * x + z * z || 1
  for (const o of candidates) {
    const t = clamp(((o.x - a.x) * x + (o.z - a.z) * z) / denom, 0, 1)
    if ((a.x + x * t - o.x) ** 2 + (a.z + z * t - o.z) ** 2 < (o.r + r) ** 2) return true
  }
  return false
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
