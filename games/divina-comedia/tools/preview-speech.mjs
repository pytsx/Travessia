import { recordings } from '../src/falas.js'

export function previewSpeech() {
  return ['v11','b6'].map(id => {
    const [voice,,duration,caption] = recordings[id]
    return {id,caption,duration,speaker:voice === 'b' ? 1 : 0}
  }).concat([
    {id:'mapa',caption:'Mapa, bolo, pipa.',duration:2,speaker:0},
    {id:'fabio',caption:'Fábio viu a lua.',duration:2,speaker:1},
  ])
}
