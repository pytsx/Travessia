import { recordings } from '../src/falas.js'

export function previewSpeech() {
  return ['v11','b6'].map(id => {
    const [voice,,duration,caption] = recordings[id]
    return {id,caption,duration,speaker:voice === 'b' ? 1 : 0}
  })
}
