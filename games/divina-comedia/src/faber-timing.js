// Faber 1.5 phoneme_id_map, after adaptation of the bundled eSpeak IDs.
// Tokens have no fixed duration. The VITS alignment path uses one frame
// per 256 PCM samples, including stress, punctuation and zero padding.
const shapes={
  MBP:[15,25,28], FV:[19,34], AA:[14,50,51,52], E:[18,59,61,62],
  I:[21,22,74], O:[27,54], U:[33,35,100],
  LN:[24,26,75,82,104], TD:[17,32], SZ:[31,38,96,108],
  R:[30,88,92,94], KG:[20,23,36,44,66],
  rest:[1,2,4,6,7,8,9,10,11,12,13],
}
const viseme=new Map(Object.entries(shapes).flatMap(([key,ids])=>ids.map(id=>[id,key])))
const pairs={161:['AA','I'],162:['AA','U'],163:['O','I'],164:['E','I'],165:['O','U']}

// The bundled pt-BR voice can aspirate a vowel after an internal "!"
// and devoice initial stops in short enumerations. Use a full pause in
// those contexts, preserving lexical content and terminal intonation.
export function faberPhrasing(text){
  if(/^\p{L}+(?:,\s+\p{L}+){2,}[.!?]?$/u.test(text)){
    // eSpeak interprets a period before a lowercase word as an abbreviation.
    return text.replace(/,\s+(\p{L})/gu,(_,first)=>'. '+first.toLocaleUpperCase('pt-BR'))
  }
  return text.replace(/!(?=\s+\p{Lu})/gu,'.')
}

export function faberMarkers(ids,frames,samples){
  if(frames.length!==ids.length)throw Error('Durações incompletas')
  const marks=[]
  const seconds=f=>f*256/22050
  function add(frame,shape){
    if(marks.at(-1)?.[1]!==shape)marks.push([seconds(frame),shape])
  }
  let cursor=0,stress=null
  for(let i=0;i<ids.length;i++){
    const id=ids[i],length=frames[i]
    if(!Number.isSafeInteger(length)||length<0)throw Error('Duração inválida')
    const first=cursor
    cursor+=length
    if(!length||!id)continue
    if(id===120||id===121){stress=first;continue}
    if(id===3){
      if(seconds(length+(frames[i+1]??0))>.09)add(first,'rest')
      continue
    }
    const onset=stress??first
    stress=null
    const pair=pairs[id]
    if(pair){
      add(onset,pair[0])
      add(onset+.6*(cursor+(frames[i+1]??0)-onset),pair[1])
    }else if(viseme.has(id))add(onset,viseme.get(id))
  }
  if(cursor*256!==samples)throw Error('Durações divergentes do PCM')
  // Very short unvoiced stops: anticipate contact into the preceding
  // phone, leaving its first half intact. At 1.13x, 43 ms of source
  // holds for one 30 Hz frame even allowing the 4 ms release.
  for(let i=1;i<marks.length-1;i++){
    if(!['MBP','FV'].includes(marks[i][1]))continue
    const start=marks[i][0]
    marks[i][0]=Math.max((marks[i-1][0]+start)/2,Math.min(start,marks[i+1][0]-.043))
  }
  return marks
}
