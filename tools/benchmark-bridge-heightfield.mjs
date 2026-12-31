// Isolate extra sample-copy cost and actual native arrival construction;
// the common staged triMesh generation already happens for both versions.
import {layout} from '../games/divina-comedia/src/mundo.js'
import {campaignChapterField,bridgeTerrainMesh,bridgeDestinationTerrainGuard,CAMPAIGN_LINKS} from '../games/divina-comedia/src/campaign-bridge-layout.js'
import {prepareHeightfieldRows,characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
await prepareCharacters()
const resolution=288,extent=72,opts={extent,resolution,bounds:{x:extent,z:extent},height:1.8,splitSupport:true}
const p=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.ceil(q*a.length)-1]
const stats=a=>({n:a.length,p50:p(a,.5),p95:p(a,.95),p99:p(a,.99),max:Math.max(...a)})
const rows=[]
for(const link of CAMPAIGN_LINKS){
 const field=campaignChapterField(layout(link.to,234891+link.from).field,link.to), meshes=[]
 for(let z=0;z<288;z+=12)meshes.push(bridgeTerrainMesh(field,-260,288,z,z+12).vertices)
 for(let i=0;i<5;i++){
  const result={link:link.id,i}
  function baseline(){const t=performance.now(),w=characterWorld(field,opts);result.base=performance.now()-t;if(w.terrainPrepared)throw Error('unexpected prepared');w.dispose()}
  function candidate(){
   const t=performance.now(),guard=bridgeDestinationTerrainGuard(field),r=prepareHeightfieldRows(field,extent,resolution,guard)
   for(const [i,vertices] of meshes.entries())if(!r.addRows(vertices,i*12,i*12+12,-260))throw Error('invalid samples')
   const preparedTerrain=r.finish(),b=performance.now(),w=characterWorld(field,{...opts,preparedTerrain})
   result.copy=b-t;result.candidate=performance.now()-b;if(!w.terrainPrepared)throw Error('unexpected fallback');w.dispose()
  }
  if(i%2){candidate();baseline()}else{baseline();candidate()}
  rows.push(result)
 }
}
const measures=Object.fromEntries(Object.entries({old:rows.map(r=>r.base),new:rows.map(r=>r.candidate),copy:rows.map(r=>r.copy),newWithCopy:rows.map(r=>r.copy+r.candidate),pairedTotalSavings:rows.map(r=>r.base-r.copy-r.candidate)}).map(([k,a])=>[k,stats(a)]))
console.log(JSON.stringify({resolution,callsAvoided:(resolution+1)**2,measures,rows},null,2))
