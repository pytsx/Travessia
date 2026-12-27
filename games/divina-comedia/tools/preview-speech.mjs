import { readFileSync } from 'node:fs'
import { recordings } from '../src/falas.js'

// Offline build metadata only. Reuse the atlas bytes already in the game,
// without exporting the script, dialogue registry or voice implementation.
// Hand-sited approximations relative to each recorded slice, in seconds.
const marks = {
  v11: [[0,'rest'],[.25,'U'],[.36,'I'],[.44,'AA'],[.65,'U'],[.87,'rest'],
    [1.29,'AA'],[1.51,'U'],[1.72,'AA'],[1.81,'E'],[2.12,'AA'],[2.34,'rest']],
  b6: [[0,'rest'],[.29,'E'],[.49,'MBP'],[.59,'I'],[.8,'E'],[.95,'rest'],
    [1.46,'AA'],[1.64,'O'],[1.82,'AA'],[1.93,'FV'],[2.04,'O'],[2.23,'E'],
    [2.39,'MBP'],[2.46,'O'],[2.61,'I'],[2.71,'FV'],[2.8,'O'],[3,'AA'],[3.34,'rest']],
}
export function previewSpeech(html) {
  return Object.entries(marks).map(([id,markers])=>{
    const [atlas,offset,duration,caption] = recordings[id]
    const file = {v:'virgilio',b:'beatriz'}[atlas]
    const bytes = readFileSync(new URL('../assets/'+file+'.mp3',import.meta.url)).toString('base64')
    const start = html.indexOf(bytes)
    if (start < 0) throw Error('Missing embedded recording '+id)
    return {game:'divina-comedia',id,offset,duration,caption,markers,start,length:bytes.length}
  })
}
