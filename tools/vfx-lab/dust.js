import dust from '../../studio/vfx/dust.json' with { type: 'json' }
export function dustSet(enhanced) {
  const layers = dust.components.map((c, i) => ({ ...c, id: ['ground', 'cloud', 'grains'][i] }))
  if (enhanced) {
    Object.assign(layers[0], {
      gradient: ['#b59a7c', '#dfc298', '#77604b'],
      turbulence: 0.09,
      opacity: 0.105,
    })
    Object.assign(layers[1], { wind: [0.85, 0, -0.3], turbulence: 0.16, opacity: 0.07 })
    layers.push({
      type: 'fragments',
      id: 'splinters',
      blend: 'alpha',
      color: '#b89265',
      burst: 17,
      spread: 1.34,
      gravity: -7.5,
      life: 0.65,
      speed: 2.6,
      size: 0.016,
      aspect: 2.7,
    })
    layers.push({
      type: 'decal',
      id: 'mark',
      position: [0, 0.004, 0],
      color: '#433329',
      blend: 'alpha',
      opacity: 0.54,
      duration: 2,
      fadeOut: 0.7,
      size: 0.75,
      sizeCurve: [0.52, 0.98, 1],
    })
  }
  return {
    version: 1,
    format: 'travessia.vfx-set',
    recipes: { dust: { ...dust, version: 2, id: 'dust', components: layers } },
  }
}
