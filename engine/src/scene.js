// Only plain, versioned JSON crosses the editor/runtime boundary.
function check(ok, message) {
  if (!ok) throw Error(message)
}
function fields(value, keys) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
    'Campos inválidos. Esperado ' + keys.join(', '),
  )
}
export function scene(schema) {
  function validate(d) {
    fields(d, ['version', 'game', 'terrain', 'mission', 'title', 'entities'])
    check(d.version === 1 && d.game === schema.game, 'Versão ou jogo incompatível')
    check(typeof d.title === 'string' && d.title.trim() && d.title.length <= 80, 'Título inválido')
    fields(d.terrain, ['seed', 'weather'])
    check(
      Number.isInteger(d.terrain.seed) && d.terrain.seed > 0 && d.terrain.seed <= 2147483647,
      'Seed de 1 a 2147483647',
    )
    check(['auto', 'clear', 'fog', 'rain', 'storm'].includes(d.terrain.weather), 'Clima inválido')
    fields(d.mission, ['first', schema.setting.key])
    const n = d.mission[schema.setting.key]
    check(
      Number.isInteger(n) && n >= schema.setting.min && n <= schema.setting.max,
      schema.setting.label + ' fora do intervalo',
    )
    check(Array.isArray(d.entities) && d.entities.length <= 128, 'Limite de 128 entidades')
    const ids = new Map()
    for (const e of d.entities) {
      fields(e, ['id', 'kind', 'x', 'z', 'size'])
      check(
        typeof e.id === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(e.id) && !ids.has(e.id),
        'ID inválido ou repetido',
      )
      ids.set(e.id, e)
      check(
        typeof e.kind === 'string' && Object.hasOwn(schema.assets, e.kind),
        'Asset desconhecido',
      )
      const a = schema.assets[e.kind]
      check(
        Number.isFinite(e.x) &&
          Number.isFinite(e.z) &&
          Math.abs(e.x) <= schema.x &&
          Math.abs(e.z) <= schema.z,
        'Posição fora do mapa',
      )
      check(Number.isFinite(e.size) && e.size >= a.min && e.size <= a.max, 'Tamanho inválido')
    }
    check(
      ids.get(d.mission.first)?.kind === schema.objective,
      'Selecione um objetivo inicial válido',
    )
    schema.validate(d, check)
    return true
  }
  function load(input) {
    const d = typeof input === 'string' ? JSON.parse(input) : structuredClone(input)
    if (d?.version === 0) {
      fields(d, ['version', 'game', 'seed', 'mission', 'title', 'entities'])
      d.terrain = { seed: d.seed, weather: 'auto' }
      delete d.seed
      d.version = 1
    }
    validate(d)
    return d
  }
  return {
    load,
    validate,
    export(d) {
      validate(d)
      return JSON.stringify(d, null, 2)
    },
  }
}
export function embedded(schema) {
  const raw = globalThis.document?.getElementById('travessia-scene')
  return raw ? scene(schema).load(raw.textContent) : null
}
