import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Triangle} from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle,treeBarkProfile} from '@travessia/engine/procedural-trees'
import {barkMorphology} from '@travessia/engine/bark-morphology'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'

const variants=Object.values(proceduralTreeVariants)
const options={directional:true,woodStyle:'plated'}
const read=(data,i)=>new Vector3().fromArray(data,i*5)
const diff=(a,b)=>a.clone().sub(b)
function basePoint(data,{vertices,weights}){const point=new Vector3();for(let i=0;i<3;i++)point.addScaledVector(read(data,vertices[i]),weights[i]);return point}

test('shared morphological bark is deterministic near-only relief, preserving substrate, foliage, lower LOD and draw groups',()=>{
 for(const recipe of variants){
  const plain=generateProceduralTree(recipe,{...options,woodStyle:'rounded'}),model=generateProceduralTree(recipe,options)
  assert.deepEqual(model,generateProceduralTree(recipe,options))
  for(const key of ['leaf','sectors','radius','height'])assert.deepEqual(model[key],plain[key])
  assert.deepEqual(model.wood.slice(1),plain.wood.slice(1))
  const [data,indices,{bark,seams}]=model.wood[0]
  assert.deepEqual(seams,plain.wood[0][2].seams)
  assert.equal(bark.substrateVertices,plain.wood[0][0].length/5)
  assert.equal(bark.substrateTriangles,plain.wood[0][1].length/3)
  assert.deepEqual(data.slice(0,bark.substrateVertices*5),plain.wood[0][0])
  assert.deepEqual(indices.slice(0,bark.substrateTriangles*3),plain.wood[0][1])
  assert.ok(bark.panels.length>25&&bark.panels.length<65)
  assert.ok(bark.panels.some(p=>p.branch===0&&p.tile>0));assert.ok(bark.panels.some(p=>p.branch>5))
  const added=model.stats.triangles[0]-plain.stats.triangles[0]
  assert.ok(added<=bark.maxExtraTriangles&&added>900)
  assert.equal(added,bark.panels.reduce((n,p)=>n+p.triangleCount,0))
  const geometry=vegetationPartGeometry('wood',model.wood[0])
  assert.equal(geometry.groups.length,0);assert.equal(geometry.index.count,indices.length)
  for(let i=bark.substrateVertices;i<geometry.attributes.position.count;i++){
   assert.ok(Math.abs(geometry.attributes.bend.getX(i)-(Math.max(0,data[i*5+1])/4.6)**2)<1e-6)
   assert.ok(Math.abs(new Vector3().fromBufferAttribute(geometry.attributes.normal,i).length()-1)<1e-5)
  }
  geometry.dispose()
 }
 assert.equal(barkPlateAtTriangle(generateProceduralTree(variants[0]).wood[0],0),null)
 assert.notEqual(treeBarkProfile(variants[0]).density,treeBarkProfile(variants[2]).density)
})

test('real plate topology corresponds to the exact optical sites; wrong seed is a falsifying control',()=>{
 for(const recipe of variants){
  const wood=generateProceduralTree(recipe,options).wood[0],[data,indices,{bark}]=wood
  const field=barkMorphology(bark.morphology),wrong=barkMorphology({...bark.morphology,seed:bark.morphology.seed+271})
  const outlines=field.outlines({resolution:256,maxPoints:8}),byKey=new Map(outlines.map(p=>[p.id+':'+p.component,p]))
  const ids=new Set(),height=[]
  let total=0,matched=0,membership=0,control=0,triangles=0
  for(const panel of bark.panels){
   assert.ok(!ids.has(panel.id));ids.add(panel.id)
   assert.deepEqual(panel.outline,byKey.get(panel.cell+':'+panel.component).contour.map(p=>[p[0],p[1]+panel.tile]))
   assert.equal(barkPlateAtTriangle(wood,panel.firstTriangle),panel)
   assert.equal(barkPlateAtTriangle(wood,panel.firstTriangle+panel.triangleCount-1),panel)
   for(let k=0;k<panel.topVertexCount;k++){
    const s=panel.substrate[k],base=basePoint(data,s),top=read(data,panel.firstVertex+k),normal=new Triangle(...s.vertices.map(i=>read(data,i))).getNormal(new Vector3())
    assert.ok(s.vertices.every(i=>i<bark.substrateVertices));assert.ok(s.weights.every(w=>w>=-1e-8&&w<=1+1e-8))
    assert.ok(Math.abs(s.weights.reduce((a,b)=>a+b,0)-1)<1e-10)
    const delta=diff(top,base),t=delta.length();height.push(t)
    assert.ok(t>.0002&&t<=.014)
    assert.ok(delta.dot(normal)>0,'outer plate vertex outside actual tube face')
   }
   for(const {top,bottom} of panel.rim){
    const local=top-panel.firstVertex,base=basePoint(data,panel.substrate[local]),a=diff(read(data,top),base),b=diff(read(data,bottom),base)
    assert.ok(a.clone().normalize().dot(b.clone().normalize())<-.999999)
    assert.equal(data[top*5+3],data[bottom*5+3]);assert.equal(data[top*5+4],data[bottom*5+4])
   }
   const edgeIncidence=new Map(),graph=new Map()
   for(let j=0;j<panel.topTriangleCount;j++){
    const [a,b,c]=indices.slice((panel.firstTriangle+j)*3,(panel.firstTriangle+j+1)*3)
    for(const [x,y] of [[a,b],[b,c],[c,a]]){
     const key=Math.min(x,y)+':'+Math.max(x,y),prior=edgeIncidence.get(key)??[0,0]
     edgeIncidence.set(key,[prior[0]+1,prior[1]+(x<y?1:-1)])
    }
   }
   for(const [key,[count,orientation]] of edgeIncidence){
    assert.ok(count<=2);if(count===2){assert.equal(orientation,0);continue}
    const [a,b]=key.split(':').map(Number)
    for(const [x,y] of [[a,b],[b,a]]){
     if(!graph.has(x))graph.set(x,[])
     graph.get(x).push(y)
    }
   }
   assert.ok(graph.size>=3&&[...graph.values()].every(v=>v.length===2))
   const seen=new Set(),pending=[graph.keys().next().value]
   while(pending.length){const k=pending.pop();if(seen.has(k))continue;seen.add(k);pending.push(...graph.get(k))}
   assert.equal(seen.size,graph.size,'one continuous simple rim, no self-touching platelet')
   assert.equal(panel.rim.length,graph.size);assert.equal(panel.triangleCount-panel.topTriangleCount,graph.size*2)
   for(let j=0;j<panel.topTriangleCount;j++){
    const idx=indices.slice((panel.firstTriangle+j)*3,(panel.firstTriangle+j+1)*3),points=idx.map(k=>read(data,k)),tri=new Triangle(...points)
    assert.ok(tri.getArea()>1e-10,'no degenerate outer faces');triangles++
    // Area-weighted sampling of actual rendered faces, not the recipe
    // outline alone. Simplification is allowed to approximate a narrow
    // edge but not invent a plate at a different optical site.
    for(const w of [[1/3,1/3,1/3],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]){
     const u=idx.reduce((sum,k,i)=>sum+w[i]*data[k*5+3],0),v=idx.reduce((sum,k,i)=>sum+w[i]*data[k*5+4],0),weight=tri.getArea()
     total+=weight;matched+=weight*(field.idAt(u,v)===panel.cell);membership+=weight*(field.plateAt(u,v)===panel.cell);control+=weight*(wrong.idAt(u,v)===panel.cell)
    }
   }
  }
  if(recipe.seed===9031)assert.ok(!ids.has('0:0:48:0'),'self-touching clipped contour is now optical only')
  assert.ok(Math.max(...height)>Math.min(...height)*3)
  console.log('bark correspondence',recipe.seed,{density:bark.morphology.density,triangles,matched:matched/total,membership:membership/total,negative:control/total})
  assert.ok(matched/total>.97&&membership/total>.91)
  assert.ok(matched/total-control/total>.30,'negative control must reject mismatched texture morphology')
  assert.equal(barkPlateAtTriangle(wood,bark.substrateTriangles-1),null);assert.equal(barkPlateAtTriangle(wood,indices.length/3),null)
 }
})

test('authored campaign tree extent and material recipe use identical profile and correct collision geometry',async()=>{
 const {campaignTreeModel,campaignTreeVariants,campaignTreeScale}=await import('../games/divina-comedia/src/campaign-tree-visual.js')
 const {campaignBarkRecipeFor}=await import('../games/divina-comedia/src/tree-bark-material.js')
 for(const key of campaignTreeVariants){
  const base=campaignTreeModel(key,'directional','rounded'),model=campaignTreeModel(key),authored={r:.53,h:12}
  assert.deepEqual(campaignTreeScale(model,authored),campaignTreeScale(base,authored))
  assert.deepEqual(model.leaf,base.leaf);assert.deepEqual(model.sectors,base.sectors);assert.equal(model.baseRadius,base.baseRadius)
  const shell=model.wood[0][2].bark,recipe=campaignBarkRecipeFor(shell.morphology)
  assert.equal(recipe.seed,shell.morphology.seed);assert.equal(recipe.detail.barkDensity,shell.morphology.density)
  for(const k of ['macro','meso','micro'])assert.equal(recipe.detail[k],shell.morphology[k])
  assert.ok(model.box.containsPoint(new Vector3().fromArray(model.wood[0][0],shell.substrateVertices*5)))
 }
})


test('generic bark density/seed and bounded thickness are authorable without changing underlying tree or geometry-material agreement',()=>{
 const r=variants[0],profile={density:.72,seed:12345}
 const a=generateProceduralTree(r,{...options,barkProfile:profile,barkThickness:.5})
 const b=generateProceduralTree(r,{...options,barkProfile:profile,barkThickness:1.5})
 const [ad,ai,{bark:ap}]=a.wood[0],[bd,bi,{bark:bp}]=b.wood[0]
 assert.deepEqual(a,generateProceduralTree(r,{...options,barkProfile:profile,barkThickness:.5}))
 assert.deepEqual(ai,bi);assert.deepEqual(a.leaf,b.leaf);assert.deepEqual(a.wood.slice(1),b.wood.slice(1))
 assert.equal(ap.morphology.density,.72);assert.equal(ap.morphology.seed,12345);assert.equal(ap.thicknessScale,.5);assert.equal(bp.thicknessScale,1.5)
 assert.deepEqual(ap.panels,bp.panels);assert.deepEqual(ad.slice(0,ap.substrateVertices*5),bd.slice(0,bp.substrateVertices*5))
 const p=ap.panels[0],base=basePoint(ad,p.substrate[0]),deltaA=read(ad,p.firstVertex).distanceTo(base),deltaB=read(bd,p.firstVertex).distanceTo(base)
 assert.ok(Math.abs(deltaB/deltaA-3)<1e-10)
 assert.throws(()=>generateProceduralTree(r,{...options,barkThickness:0}))
 assert.throws(()=>generateProceduralTree(r,{...options,barkThickness:3}))
 assert.throws(()=>generateProceduralTree(r,{...options,barkProfile:{density:4}}))
 assert.throws(()=>generateProceduralTree(r,{...options,barkProfile:null}))
 assert.throws(()=>generateProceduralTree(r,{woodStyle:'rounded',barkThickness:1}))
 assert.throws(()=>treeBarkProfile(r,null))
})
