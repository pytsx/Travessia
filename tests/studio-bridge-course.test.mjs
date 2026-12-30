import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {studioTransition} from '../studio/scene-transition.js'
import {createStudioNavigationProbe} from '../studio/navigation.js'
const edit=(doc,type,extras={})=>authorChapter(doc,{type,id:'course-project',title:'Caminho',chapter:'Norte',...extras})
export function route(){
 const d=blank()
 landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6})
 edit(d,'start')
 const z=d.playerSpawn.z
 edit(d,'mission',{mission:{when:'reach',title:'Cruzar',x:0,z:z-20,radius:1.5,reward:'Chave'}})
 edit(d,'append',{chapter:'Outra margem',location:'bridge'})
 edit(d,'mission',{chapter:'Outra margem',mission:{when:'reach',title:'Chegar',x:0,z:z-30,radius:1,reward:'Selo'}})
 edit(d,'open',{scene:d.bridgeCourse.from})
 validate(d)
 return d
}
test('um vale editável em duas direções sem duplicar as entidades no JSON',()=>{
 const d=route(),c=d.bridgeCourse
 assert.equal(d.campaign.collection.documents[1].world.sharedWith,c.from)
 d.entities.push({id:1,kind:'block',x:6,z:5,y:0,scale:1,yaw:0,solid:true})
 const second=campaignWorld(campaignData(d),c.to)
 assert.equal(second.entities[0].id,1)
 second.entities[0].x=7
 edit(second,'open',{scene:c.from})
 assert.equal(second.entities[0].x,7)
 const doc=campaignData(second)
 checkCampaign(doc)
 assert.equal(sceneDoc(doc.document,c.to).world.entities[0].x,7)
 assert.throws(()=>edit(d,'course',{course:{start:3,end:2,sign:-1}}))
 assert.throws(()=>edit(d,'course',{course:{ahead:0}}))
 const corrupt=structuredClone(d)
 corrupt.campaign.collection.documents[1].world.entities=[]
 assert.throws(()=>validate(corrupt),/margem/)
})
test('Recast liga as cabeceiras do tabuleiro nativo em ambos os sentidos',async()=>{
 const d=route(),{field}=makeWorld(d)
 const nav=await createStudioNavigationProbe(d.navigation,{field,entities:[],colliders:[],extent:48,clearSegment:()=>true})
 try{
   for(const [a,b] of [[d.navigation.start,d.navigation.end],[d.navigation.end,d.navigation.start]]){
     const r=nav.route(a,b)
     assert.ok(r.distance>=19&&r.distance<24,JSON.stringify(r))
   }
 }finally{nav.dispose()}
})
test('preparação e ida e volta só com apoio no tabuleiro, uma única recompensa',async()=>{
 const d=route(),c=d.bridgeCourse,{field}=makeWorld(d),v=campaignVisit(campaignData(d))
 const stream=studioTransition(d,{segmentObject:()=>({}),segmentVisibility(){}})
 const body={x:0,z:d.playerSpawn.z,grounded:true}
 await stream.start(body.z,body)
 const walk=async z=>{
   body.z=z;stream.update(z,body);await new Promise(resolve=>setImmediate(resolve));stream.update(z,body)
   assert.equal(v.step(body,null,null,stream,field),undefined)
 }
 await walk(c.center-10);assert.equal(v.id,c.from)
 await walk(c.center+10)
 for(const n of [-1,1,-1])for(let i=-10;i<=10;i++)await walk(c.center+i*n)
 assert.equal(v.id,c.to);assert.equal(v.region,c.to)
 await walk(c.center+11);assert.equal(v.region,c.from)
 assert.deepEqual(v.items,['Chave'])
 assert.ok(stream.state().visited>=5)
 stream.dispose()
})
