// Compare actual shader storage, owner lookup and growth under WebGL2 to
// the coordinates fed to the CPU contact solver. No second GLSL equation.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {MeshStandardMaterial} from '@travessia/engine/three'
import {growPoint} from '@travessia/engine/crown-growth'
import {applyCrownGrowth,crownView} from '../engine/src/crown-view.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'

const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await b.newPage({offline:true})
const seed=234890,reports=[]
try{
 for(const age of [0,100000]){
   const g=new Game({...fresh('Talude'),seeds:{0:seed,1:seed+1},...(age?{genesis:1,genesisAge:age,genesisWindSeed:seed}:{})})
   const plan=prepareCampaignLink(g),visit=g.prepareForestVisit()
   const rows=visit.manifest.trees.map(r=>visit.tree(r.index))
   const view=crownView(rows.map(r=>r.descriptor)),material=applyCrownGrowth(new MeshStandardMaterial(),view)
   try{
     const shader={uniforms:{},vertexShader:'// START\n#include <beginnormal_vertex>\n#include <begin_vertex>'}
     material.onBeforeCompile(shader)
     const {crownSalt,crownMask}=shader.uniforms
     const points=[],reference=[],q=[]
     for(const {model,descriptor:d} of rows){
       const m=d.m.elements
       // All owners and all LODs. Densely sample steered trees.
       for(const [v] of model.wood)for(let i=0;i<v.length;i+=5*(d.crown.passes?5:89)){
         const x=v[i],y=v[i+1],z=v[i+2]
         points.push(x,y,z,m[12],m[14])
         reference.push(...growPoint(d.crown.data,x,y,z,q))
       }
     }
     const encode=a=>Buffer.from(a.buffer).toString('base64')
     const result=await p.evaluate(({source,bytes,mask,salt,vertices,expected})=>{
       const gl=document.createElement('canvas').getContext('webgl2')
       const decode=b=>new Float32Array(Uint8Array.from(atob(b),s=>s.charCodeAt(0)).buffer)
       const input=decode(vertices),ref=decode(expected),out=new Float32Array(ref.length)
       const program=gl.createProgram()
       function attach(stage,text){
         const s=gl.createShader(stage)
         gl.shaderSource(s,'#version 300 es\nprecision highp float;\nprecision highp int;\n'+text)
         gl.compileShader(s)
         if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
         gl.attachShader(program,s)
       }
       attach(gl.VERTEX_SHADER,source+`
        layout(location=0) in vec3 pt;
        layout(location=1) in vec2 owner;
        out vec3 result;
        void main(){
          mat3 jac;
          int row=crownOwner(owner);
          result=row<0?vec3(1.e6):growCrown(pt,row,jac);
          gl_Position=vec4(0.,0.,0.,1.);
        }`)
       attach(gl.FRAGMENT_SHADER,'out vec4 color;void main(){color=vec4(1.);}')
       gl.transformFeedbackVaryings(program,['result'],gl.INTERLEAVED_ATTRIBS)
       gl.linkProgram(program)
       if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
       gl.useProgram(program)
       gl.uniform1i(gl.getUniformLocation(program,'crownMask'),mask)
       gl.uniform1ui(gl.getUniformLocation(program,'crownSalt'),salt)
       gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
       gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
       gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
       gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,4,mask+1,0,gl.RGBA,gl.FLOAT,decode(bytes))
       gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,input,gl.STATIC_DRAW)
       gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0)
       gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12)
       const destination=gl.createBuffer()
       gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,destination)
       gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,out.byteLength,gl.STREAM_READ)
       gl.enable(gl.RASTERIZER_DISCARD)
       gl.beginTransformFeedback(gl.POINTS)
       gl.drawArrays(gl.POINTS,0,input.length/5)
       gl.endTransformFeedback()
       gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,out)
       let maxLocalError=0
       for(let i=0;i<out.length;i+=3)maxLocalError=Math.max(maxLocalError,Math.hypot(out[i]-ref[i],out[i+1]-ref[i+1],out[i+2]-ref[i+2]))
       return {points:input.length/5,maxLocalError,gl:gl.getError()}
     },{source:shader.vertexShader.split('// START')[0],bytes:encode(view.texture.image.data),
       salt:crownSalt.value,mask:crownMask.value,vertices:encode(Float32Array.from(points)),expected:encode(Float32Array.from(reference))})
     reports.push({seed,age,trees:rows.length,bytes:view.texture.image.data.byteLength,...result})
     assert.equal(result.gl,0)
     assert(result.points>0&&result.maxLocalError<.00005,JSON.stringify(result))
   }finally{
     view.texture.dispose();material.dispose()
     for(const game of [g,plan.next]){game.disposeForestVisit();game.disposeMotion()}
   }
 }
 console.log(JSON.stringify(reports,null,2))
}finally{await b.close()}
