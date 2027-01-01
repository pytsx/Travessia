import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {generateWorld} from '@travessia/engine'
import {riverContinuation,riverContinuationProfile,riverContinuationNativeWater,riverContinuationWater} from '@travessia/engine/river-continuation'
import {relief} from '../games/divina-comedia/src/relevo.js'
const recipe={version:1,length:60,columns:24,waterColumns:30,bend:[-22,22]}
const spec={generator:'terrain',seed:42,size:[40,40],margin:2,resolution:64,biome:'river',hour:12,weather:'clear',valley:{radius:3,amplitude:7,crossingOffset:0,pathEnd:15,start:15,end:-15},water:{components:[],sharpness:0,current:[.52,0]}}
const steps=(g,extent)=>{
 const p=g.attributes.position,d=g.attributes.depth,index=g.index
 assert.ok(p.array.every(Number.isFinite)&&d.array.every(Number.isFinite)&&g.attributes.normal.array.every(Number.isFinite))
 let min=Infinity
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2),x=p.getX(a),z=p.getZ(a)
  const area=Math.abs((p.getX(b)-x)*(p.getZ(c)-z)-(p.getX(c)-x)*(p.getZ(b)-z))
  assert.ok(area>0);min=Math.min(min,area)
 }
 for(let i=0;i<p.count;i++)assert.ok(Math.abs(p.getZ(i))<=extent+1e-5)
 return min
}
test('dense continuation recipe and bounded land footprint reject invalid water before exposure',()=>{
 for(const bend of [[,22],[22,,],Array(2),[0,NaN],[Infinity,0]])assert.throws(()=>riverContinuationProfile({...recipe,bend}),/Invalid river/)
 const field=generateWorld(spec),initial=field.heights.slice()
 const outside=riverContinuation(field,{...recipe,bend:[-32,32]})
 assert.throws(()=>riverContinuationNativeWater(field,outside,{columns:396,rows:48,span:40}),/leaves native terrain width/)
 assert.deepEqual(field.heights,initial)
 const valid=riverContinuation(field,{...recipe,bend:[0,0]}),mesh=riverContinuationNativeWater(field,valid,{columns:396,rows:48,span:40}).geometry
 try{steps(mesh,valid.extent)}finally{mesh.dispose()}
 assert.deepEqual(field.heights,initial)
})
test('full-span water redistributes only duplicate continuation gap columns; native center and legacy supplied geometry preserved',()=>{
 const f=relief(0,234890),p=riverContinuation(f,recipe),columns=396,rows=48,span=144,source=new T.PlaneGeometry(1,1,columns,rows)
 const pos=source.attributes.position,depth=new Float32Array(pos.count),stride=columns+1
 for(let i=0;i<pos.count;i++){const x=pos.getX(i)*span,z=f.river(x)-pos.getY(i)*(f.radius(x)+1.9)*2,h=f.surface(x);pos.setXYZ(i,x,h,z);depth[i]=Math.max(0,h-f.bed(x,z))}
 source.setAttribute('depth',new T.BufferAttribute(depth,1))
 const direct=riverContinuationNativeWater(f,p,{columns,rows,span}),old=riverContinuationWater(source,f,p,{columns,rows})
 try{
  const w=direct.grid.columns+1,g=direct.geometry
  assert.equal(w,columns+2*recipe.waterColumns+1);steps(g,p.extent);steps(old.geometry,p.extent)
  assert.deepEqual(g.attributes.position.array,old.geometry.attributes.position.array);assert.deepEqual(g.attributes.depth.array,old.geometry.attributes.depth.array)
  for(let j=0;j<=rows;j++)for(let k=0;k<=columns;k++){
   const a=j*w+k+recipe.waterColumns,b=j*stride+k
   for(const name of ['position','depth','uv']){const x=g.attributes[name],y=source.attributes[name];assert.deepEqual(x.array.slice(a*x.itemSize,(a+1)*x.itemSize),y.array.slice(b*y.itemSize,(b+1)*y.itemSize))}
  }
  for(let k=1;k<w;k++)assert.ok(g.attributes.position.getX(k)>g.attributes.position.getX(k-1))
 }finally{direct.geometry.dispose();old.geometry.dispose();source.dispose()}
})
test('generic callback and native adapter fail closed for nonfinite buffers without changing authoritative bed',()=>{
 const f=relief(0,234890),p=riverContinuation(f,recipe),before=f.heights.slice(),bad={...f,surface:()=>NaN}
 assert.throws(()=>riverContinuationNativeWater(bad,p,{columns:32,rows:12,span:138}),/Nonfinite/)
 const source=new T.PlaneGeometry(1,1,4,2),pos=source.attributes.position
 for(let i=0;i<pos.count;i++)pos.setXYZ(i,pos.getX(i)*138,0,0)
 source.setAttribute('depth',new T.Float32BufferAttribute(new Float32Array(pos.count),1));source.attributes.depth.setX(2,NaN)
 try{assert.throws(()=>riverContinuationWater(source,f,p,{columns:4,rows:2}),/Nonfinite/)}finally{source.dispose()}
 assert.deepEqual(f.heights,before)
})
