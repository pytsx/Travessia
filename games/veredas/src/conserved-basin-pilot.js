// Explicit test-only source and original fixture. Never in playable preview.
import {triangleVolumeAt} from '@travessia/engine/surface-basin'
import {createBasinRuntime,basinRequire as req,pilotBounds} from './conserved-basin-runtime.js'
export {pilotBounds}
const RECEIPT='veredas-native-pilot-explicit-40L-v1', litres=.04
export function createBasinPilot(w,record=null){
 const runtime=createBasinRuntime(w,record,{source:RECEIPT,validateRecord:s=>s.water.version===1&&s.water.poured===litres&&JSON.stringify(s.water.receipts)===JSON.stringify([[RECEIPT,litres]])})
 runtime.charge=store=>runtime.controlledSource((basin,surveyed)=>{
  req(w.pages.revision>0&&w.surface(3,4.5)?.y<2.9,'escave primeiro a célula real')
  const chosen=surveyed.cells.filter(c=>c.y[0]<2.85).map(c=>({c,cap:triangleVolumeAt(c,c.y[0]+.62)})).sort((a,b)=>b.cap-a.cap)[0]
  req(chosen?.cap>=litres,'capacidade insuficiente')
  const [x,_,z]=chosen.c.points.reduce((s,p)=>p.map((v,i)=>s[i]+v/3),[0,0,0])
  return basin.pour({id:RECEIPT,revision:surveyed.revision,atTick:basin.tick,x,z,volumeM3:litres})
 },store)
 return runtime
}
