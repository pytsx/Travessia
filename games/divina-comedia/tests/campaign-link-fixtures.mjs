import { regions } from '../src/mundo.js'
import { fresh } from '../src/memoria.js'

// Fixture declares completed persisted missions, never bridge victories or
// player position/health. Actual Game/Mission tests verify every record below.
const linkIds = ['selva-aqueronte','aqueronte-vendaval','vendaval-cocito','cocito-sete-marcas',
  'sete-marcas-eden','eden-esferas','esferas-empireo']
export const bridgeCases=Object.freeze(linkIds.map((id,from)=>Object.freeze({
  id,from,to:from+1,region:regions[from].name,destination:regions[from+1].name,
  guide:regions[from+1].guide,encounterIds:Object.freeze([8001+10*from,8002+10*from]),
  farewell:from===4,
})))
export function completedCampaignFixture(from,{complete=true}={}){
  if(!Number.isSafeInteger(from)||from<0||from>=bridgeCases.length)throw RangeError('Invalid bridge chapter')
  const data=fresh('Prova Ponte '+(from+1))
  Object.assign(data,{chapter:from,origin:'ice',difficulty:.57,seeds:Object.fromEntries(Array.from({length:from+2},(_,i)=>[i,234890+i]))})
  for(let i=0;i<=from;i++){
    const r=regions[i], boss=r.spawns.findIndex(([id])=>id===r.boss)
    if(boss<0)throw Error('Missing authored mission boss')
    const finished=complete||i<from
    data.levels[i]={taken:r.items.map((_,id)=>id),dead:finished?[boss]:[],heard:r.talk!=null}
    if(finished)data.kills++
    if(r.talk!=null)data.choices[i]=i===5?2:1
  }
  if(from>=5)data.blessing=data.choices[5]
  // Do not preset farewell: V must still play and acknowledge the real v10.
  return data
}
export function selectBridgeCases(raw){
  if(raw==null||raw==='all')return bridgeCases
  if(!/^[0-6](,[0-6])*$/.test(raw))throw TypeError('BRIDGE_CASES must be all or comma-separated chapter indices 0..6')
  const ids=raw.split(',').map(Number)
  if(new Set(ids).size!==ids.length)throw TypeError('Duplicate bridge case')
  return ids.map(i=>bridgeCases[i])
}
