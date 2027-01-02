import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync,rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as T from '@travessia/engine/three'

const tmp=mkdtempSync('.wardrobe-test-')
let runtime
try{
  const out=join(tmp,'test.mjs')
  await build({stdin:{contents:"export {actors,humanRig} from './engine/src/humans.js';export {createRigWardrobe,createRigSkinCache} from './engine/src/garments.js';export {dispose} from './engine/src/meshes.js';export {outfit} from './games/divina-comedia/src/corpo.js';export {Art} from './games/divina-comedia/src/arte.js';export {passengers} from './games/titanic/src/survivors.js'",resolveDir:process.cwd()},loader:{'.webp':'empty','.gz':'binary'},external:['three','three/*'],bundle:true,format:'esm',outfile:out})
  runtime=await import(pathToFileURL(out))
}finally{rmSync(tmp,{recursive:true,force:true})}
const data=await runtime.actors(),{createRigWardrobe,createRigSkinCache,dispose}=runtime
function rig(scene,model='man'){return Object.assign(runtime.humanRig(scene,data[model]),{source:data[model]})}
const recipe={material:'cloth',rows:[[.685,.309,.252,-.025],[.97,.226,.178,-.027,.021],[1.2,.19,.146,-.009]],segments:12,arc:.39,centre:.1,widthScale:.88,yOffset:-.035,fold:.009,harmonics:[[13,2,1],[23,-3,.45]],dropWave:[.09,8],uv:[.3,.7],bands:[[.48,'thigh_l'],[.96,'pelvis'],[1.09,'spine_01'],[1.23,'spine_02'],[1.4,'spine_03'],[1.65,'neck_01']],baseBlend:{left:'thigh_l',right:'thigh_r',anchor:'pelvis',bias:.5,span:.82},cap:{bone:'spine_03',offset:-.031}}

// Independent oracle of the pre-extraction panel math, with original operation
// order. Same runtime trig and Float32 normalization avoid OS rounding noise.
function originalPanel(rig) {
  const xyz=[],idx=[],uv=[],ji=[],wt=[],{rows,segments:N,arc,centre}=recipe,joint=name=>rig.list.indexOf(rig.bones[name])
  for(let r=0;r<rows.length;r++){
    const [y,w,d,z=0,drop=0]=rows[r]
    for(let i=0;i<=N;i++){
      const u=i/N,ang=centre+(u*2-1)*arc,x=Math.sin(ang),front=Math.cos(ang)
      const folds=.009*(Math.cos(ang*13+y*2)+.45*Math.cos(ang*23-y*3))
      xyz.push(x*(w*.88+folds),y-.035-drop*(front*front+.09*Math.cos(ang*8)),z+front*(d+folds));uv.push(u,(y-.3)*.7)
      const controls=[[.48,x>0?'thigh_l':'thigh_r'],[.96,'pelvis'],[1.09,'spine_01'],[1.23,'spine_02'],[1.4,'spine_03'],[1.65,'neck_01']]
      const j=Math.max(1,controls.findIndex(([height])=>height>=y)),[y0,b0]=controls[j-1],[y1,b1]=controls[j],f=T.MathUtils.clamp((y-y0)/(y1-y0),0,1)
      if(j===1){const left=T.MathUtils.clamp(.5+x*.82,0,1);ji.push(joint('thigh_l'),joint('thigh_r'),joint('pelvis'),0);wt.push(left*(1-f),(1-left)*(1-f),f,0)}else{ji.push(joint(b0),joint(b1),0,0);wt.push(1-f,f,0,0)}
      const k=r*(N+1)+i;if(i&&r)idx.push(k-N-2,k-N-1,k,k-N-2,k,k-1)
    }
  }
  const center=xyz.length/3,[y,,,z]=rows.at(-1);xyz.push(0,y-.035-.031,z);uv.push(.5,(y-.3)*.7);ji.push(joint('spine_03'),0,0,0);wt.push(1,0,0,0);for(let i=center-N-1;i<center-1;i++)idx.push(i,i+1,center)
  // Authored contours pass through the same bind-space deformation as the skin.
  for(let i=0;i<xyz.length;i+=3){
    const p=rig.source.fitPoint(...xyz.slice(i,i+3))
    xyz.splice(i,3,...p)
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ji,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(wt,4));g.setIndex(idx);g.computeVertexNormals();new T.SkinnedMesh(g).normalizeSkinWeights();return g
}

test('declarative panel matches original contours, UVs, normals, bind weights and winding on both actual rigs',()=>{
  for(const model of ['man','woman']){
    const scene=new T.Group(),r=rig(scene,model),cloth=new T.MeshPhongMaterial(),w=createRigWardrobe(r,{materials:{cloth}}),mesh=w.panel(recipe),expected=originalPanel(r)
    assert.equal(mesh.skeleton,r.skeleton);assert.equal(mesh.geometry.attributes.position.count,40);assert.equal(mesh.geometry.index.count,180)
    for(const key of Object.keys(expected.attributes))assert.deepEqual(mesh.geometry.attributes[key].array,expected.attributes[key].array,key+' '+model)
    assert.deepEqual(mesh.geometry.index.array,expected.index.array)
    const weight=mesh.geometry.attributes.skinWeight;for(let i=0;i<weight.count;i++)assert.ok(Math.abs(weight.getX(i)+weight.getY(i)+weight.getZ(i)+weight.getW(i)-1)<1e-6)
    r.bones.spine_02.rotateY(.2);scene.updateMatrixWorld(true)
    const p=mesh.getVertexPosition(29,new T.Vector3());assert.ok(p.toArray().every(Number.isFinite));assert.ok(p.distanceTo(new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,29))>.01)
    expected.dispose();dispose(scene)
  }
})

test('validated socket and registry fail before adding geometry; attachment follows its bone with immutable local parts',()=>{
  const scene=new T.Group(),r=rig(scene),geometry=new T.BoxGeometry(),mat=new T.MeshPhongMaterial(),w=createRigWardrobe(r,{materials:{cloth:mat},geometries:{box:geometry}}),before=r.root.children.length,count=r.bones.spine_03.children.length
  for(const invalid of [{...recipe,rows:[[0,-1,1],[1,1,1]]},{...recipe,segments:0},{...recipe,material:'unknown'},{...recipe,bands:[[0,'missing'],[2,'pelvis']]},{...recipe,cap:{bone:'unknown',offset:1}},{...recipe,widthScale:Infinity}])assert.throws(()=>w.panel(invalid))
  const piece={geometry:'box',material:'cloth',at:[0,.01,.02],scale:[.1,.2,.3],rotation:[.1,0,.2]},attach={bone:'spine_03',at:[0,1.3,.25],pieces:[piece]}
  for(const invalid of [{...attach,bone:'unknown'},{...attach,at:[NaN,0,0]},{...attach,pieces:[piece,{...piece,geometry:'unknown'}]},{...attach,pieces:[{...piece,scale:[1,0,1]}]},{...attach,rotation:[0,NaN,0]}])assert.throws(()=>w.attachment(invalid))
  assert.equal(r.root.children.length,before);assert.equal(r.bones.spine_03.children.length,count)
  const socket=w.attachment(attach);scene.updateMatrixWorld(true);const part=socket.children[0],position=part.getWorldPosition(new T.Vector3()),local=part.matrix.clone()
  r.bones.spine_03.rotateX(.5);scene.updateMatrixWorld(true);assert.ok(position.distanceTo(part.getWorldPosition(new T.Vector3()))>.01);assert.deepEqual(part.matrix.elements,local.elements);assert.equal(part.geometry,geometry);assert.equal(part.material,mat);assert.deepEqual(part.rotation.toArray().slice(0,3),piece.rotation)
  dispose(scene)
})

test('skinned cache shares authored buffers only within recipe/rig variant; mesh/skeleton and disposal stay per scene',()=>{
  const scene=new T.Group(),a=rig(scene),b=rig(scene),female=rig(scene,'woman'),mat=new T.MeshPhongMaterial(),w=createRigWardrobe(a,{materials:{cloth:mat}}),first=w.panel(recipe),second=w.panel(recipe)
  let disposed=0;first.geometry.addEventListener('dispose',()=>disposed++);second.geometry.addEventListener('dispose',()=>disposed++)
  const merged=w.merge('cloth');assert.equal(disposed,2);assert.equal(merged.geometry.attributes.position.count,80)
  const cache=createRigSkinCache();cache.capture(a,'panel-v1',[merged]);assert.throws(()=>cache.capture(a,'panel-v1',[merged]),/Duplicate/);assert.throws(()=>w.merge('cloth'),/Cached/)
  assert.equal(cache.bind(b,'other'),false);assert.equal(cache.bind(female,'panel-v1'),false);assert.equal(cache.bind(b,'panel-v1'),true)
  const other=b.root.children.find(o=>o.isSkinnedMesh);assert.equal(other.geometry,merged.geometry);assert.equal(other.material,merged.material);assert.notEqual(other.skeleton,merged.skeleton);assert.equal(createRigWardrobe(b,{materials:{cloth:mat}}).merge('cloth'),null)
  let geometryDisposed=0,materialDisposed=0;merged.geometry.addEventListener('dispose',()=>geometryDisposed++);mat.addEventListener('dispose',()=>materialDisposed++)
  cache.clear();assert.equal(geometryDisposed,0);assert.equal(materialDisposed,0);assert.equal(cache.bind(female,'panel-v1'),false)
  dispose(scene);assert.equal(geometryDisposed,1);assert.equal(materialDisposed,1)
})

function counts(root){let draws=0,vertices=0,indices=0;root.traverse(o=>{if(!o.isMesh&&!o.isSprite)return;draws++;vertices+=o.geometry?.attributes?.position?.count??0;indices+=o.geometry?.index?.count??0});return [draws,vertices,indices]}
function makeArt(){const tex=new T.Texture();return new runtime.Art({sky:tex,actors:data,armor:Array(4).fill(tex),tiles:[tex,tex],light:tex})}
function divina(a,id,player){const scene=new T.Group(),body=new T.Group();scene.add(body);const m={kind:player?'player':id===5?'guarda':'friend',x:0,z:0,hp:90,face:id,moving:0,wind:0,swing:0};const motion=runtime.outfit(a,body,m,id,'#243e56','@#e3aa53',{i:0,height:()=>0});scene.updateMatrixWorld(true);return {scene,body,m,motion,meshes:body.getObjectByName('Humano').children.filter(o=>o.isSkinnedMesh)}}

test('real Divina tunic and cached enemy preserve authored mesh counts, motion, and scene rebuild',()=>{
  // One skinned interior per speaking face, plus the duplicated lower rim.
  // The exterior keeps its triangle budget. Cached enemies have no mouth rig.
  const a=makeArt(),actors=[[0,true,[154+1,21554+2721+51,81672+15804]],[1,false,[32+1,14222+2693+49,66717+15648]],[5,false,[26,10852,51255]],[5,false,[26,10852,51255]]].map(([id,p,expected])=>{const actor=divina(a,id,p);assert.deepEqual(counts(actor.body),expected);actor.m.moving=2;for(let i=0;i<60;i++){actor.m.z-=2/60;actor.motion.run(1/60,false)}actor.scene.updateMatrixWorld(true);assert.deepEqual(counts(actor.body),expected);assert.ok(actor.meshes.every(mesh=>mesh.getVertexPosition(0,new T.Vector3()).toArray().every(Number.isFinite)));return actor})
  for(const [i,mesh] of actors[2].meshes.entries()){assert.equal(mesh.geometry,actors[3].meshes[i].geometry);assert.notEqual(mesh.skeleton,actors[3].meshes[i].skeleton)}
  // A reopened scene builds the same appearance from its original app-owned
  // recipe; no wardrobe state or generated buffers enter the save schema.
  const rebuilt=divina(makeArt(),5,false);for(const [i,mesh] of rebuilt.meshes.entries()){assert.notEqual(mesh.geometry,actors[2].meshes[i].geometry);for(const [name,attr] of Object.entries(mesh.geometry.attributes))assert.deepEqual(attr.array,actors[2].meshes[i].geometry.attributes[name].array)}
  const all=new T.Group();for(const a of [...actors,rebuilt])all.add(a.scene);dispose(all)
})

test('real Titanic vest remains a native rig socket and instanced panels through swimming and rescue',async()=>{
  const scene=new T.Group(),yard={glow(p,c,x,y,z,size,opacity){const o=new T.Sprite(new T.SpriteMaterial({color:c,opacity}));p.add(o);o.position.set(x,y,z);o.scale.setScalar(size);return o}},game={survivors:[{id:0,x:0,z:0,yaw:.1,seat:-1},{id:1,x:3,z:2,yaw:.3,seat:-1}],boat:{x:0,z:9,rudder:.2},target:null,transfer:0,climate:{state:{swell:1}}},boat=new T.Group();boat.updateMatrixWorld(true)
  const update=await runtime.passengers(scene,yard,game);scene.updateMatrixWorld(true);assert.deepEqual(counts(scene),[28,22742,127668]);const sockets=scene.children.map(person=>person.getObjectByName('spine_03').children.find(o=>o.isGroup&&o.children.some(p=>p.isInstancedMesh&&p.count===5)))
  assert.ok(sockets.every(Boolean));const states=sockets.map(s=>({world:s.matrixWorld.clone(),pieces:s.children.map(p=>[p.matrix.clone(),p.isInstancedMesh?p.instanceMatrix.array.slice():null])}));assert.ok(sockets.every(s=>s.children.some(p=>p.isInstancedMesh&&p.count===2)))
  for(let i=0;i<60;i++)update(game,i/60,boat,false);scene.updateMatrixWorld(true);assert.deepEqual(counts(scene),[28,22742,127668]);game.survivors[0].seat=0;game.survivors[0].boarded=1;for(let i=60;i<120;i++)update(game,i/60,boat,false);scene.updateMatrixWorld(true)
  for(const [i,socket] of sockets.entries()){assert.notDeepEqual(socket.matrixWorld.elements,states[i].world.elements);for(const [j,piece] of socket.children.entries()){assert.deepEqual(piece.matrix.elements,states[i].pieces[j][0].elements);if(piece.isInstancedMesh)assert.deepEqual(piece.instanceMatrix.array,states[i].pieces[j][1])}}
  assert.deepEqual(counts(scene),[28,22742,127668]);dispose(scene)
})
