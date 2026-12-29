// Compare the actual production wind shader's displaced world position with
// the CPU counterpart, using transform feedback (not a parallel GLSL model).
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import * as T from 'three'
import {campaignTreeModel,campaignTreeVariants,campaignLimbAmplitude} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {vegetationVertexArrays,createVegetationWindClock,createVegetationBranchView,applyVegetationWind,vegetationPoseSnapshot,evaluateVegetationPose} from '../engine/src/vegetation.js'
import {createVegetationBranchTable,structuralBranchResponseMax} from '../engine/src/vegetation-branch-response.js'
const f32=a=>Array.from(a,Math.fround),I=f32(new T.Matrix4().elements)
function source(profile,spatial,table){
 const branches=createVegetationBranchView(table),clock=createVegetationWindClock({spatial,branches}),m=new T.MeshBasicMaterial(),restore=applyVegetationWind(m,profile,clock)
 const shader={uniforms:{},vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>'}
 m.onBeforeCompile(shader)
 const prefix=shader.vertexShader.slice(0,shader.vertexShader.indexOf('vec4 mvPosition'))
 const body=shader.vertexShader.slice(shader.vertexShader.indexOf('vec4 mvPosition'),shader.vertexShader.indexOf('#include <worldpos_vertex>'))
 restore();m.dispose();clock.field?.texture.value.dispose();branches.dispose()
 return '#version 300 es\nprecision highp float;\n#define USE_INSTANCING\n#define attribute in\n#define texture2D texture\nin vec3 position;uniform mat4 instanceMatrix,modelMatrix,viewMatrix,modelViewMatrix,projectionMatrix;out vec3 posed;\n'+prefix+'\nvoid main(){vec3 transformed=position;'+body+'\nposed=vegetationWorldPosition.xyz; }'
}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage(),rows=[];await page.setContent('<canvas id="canvas" width="1" height="1"></canvas>')
 await page.evaluate(()=>{const gl=document.getElementById('canvas').getContext('webgl2');if(!gl)throw Error('No WebGL2');window.gl=gl})
 for(const variant of campaignTreeVariants){
  const articulated=true,arrays=vegetationVertexArrays(campaignTreeModel(variant,'directional','weathered',articulated).wood[0],vegetationParts.wood)
  for(const spatial of [false,true])for(const space of ['batch','world']){
   const profile={...vegetationParts.wood,space,limbAmplitude:campaignLimbAmplitude,limbResponseMax:structuralBranchResponseMax}
   for(let i=0;i<12;i++){
    const matrix=new T.Matrix4().compose(new T.Vector3(4+i*1.8,2,-35+i*2),new T.Quaternion().setFromEuler(new T.Euler(.02*i,i*.81,.012*i)),new T.Vector3(1.1+i*.13,2.5,1.1+i*.13))
    if(articulated){matrix.elements[4]+=.02*i;matrix.elements[6]-=.016*i}
    const instanceMatrix=f32(matrix.elements),modelMatrix=space==='world'||articulated?f32(new T.Matrix4().makeTranslation(-3,.25,10).elements):I
    const own='test-tree',groups=Array.from({length:9},(_,j)=>({id:j+1,reactionId:own+':'+(j+1),profile:'limb-2-2'})),table=createVegetationBranchTable([{id:own,x:instanceMatrix[12],z:instanceMatrix[14],groups},...Array.from({length:219},(_,j)=>({id:'other'+j,x:j*3+500,z:j*7+200,groups:[]}))],{responseMax:structuralBranchResponseMax});assert.ok(table);const active=i%3!==0,g=i%9+1,dx=[-.40,.649,.10][i%3],dy=[.35,0,-.55][i%3],dz=[.35,0,.20][i%3];table.commit({tick:1,revision:1,disposed:false,forEachActive(fn){if(active)fn(own+':'+g,dx,dy,dz)}});const vertex=source(profile,spatial,table),branch={keys:Array.from(table.keys),values:Array.from(table.values),mask:table.mask,salt:table.salt,rows:table.rows,maxGroups:table.maxGroups,active:table.active};
    const bytes=new Uint8Array(32*32*4);for(let j=0;j<bytes.length;j++)bytes[j]=(j*31+i*13)%256
    const field=spatial?{size:32,bytes,bounds:[-155,1/320,1/64],blend:i/11,revision:i}:null
    const snap=vegetationPoseSnapshot({tick:i,time:i*3.389,strength:[0,.72,1.9,2.6][i%4],origin:[i*.33,-i*.19],field})
    const got=await page.evaluate(({vertex,positions,bend,limbFlex,limbGroups,instanceMatrix,modelMatrix,snap,field,branch})=>{
     const gl=window.gl,N=bend.length,program=gl.createProgram(),compile=(type,s)=>{const sh=gl.createShader(type);gl.shaderSource(sh,s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh}
     const vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(1.);}')
     gl.attachShader(program,vs);gl.attachShader(program,fs);gl.transformFeedbackVaryings(program,['posed'],gl.INTERLEAVED_ATTRIBS);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program)
     const va=gl.createVertexArray();gl.bindVertexArray(va);const buffers=[]
     function buffer(name,data,n){const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,0,0)}
     buffer('position',positions,3);buffer('bend',bend,1);if(limbFlex)buffer('limbFlex',limbFlex,4);buffer('limbGroup',limbGroups,1)
     const u=n=>gl.getUniformLocation(program,n),m=(name,data)=>gl.uniformMatrix4fv(u(name),false,data)
     m('instanceMatrix',instanceMatrix);m('modelMatrix',modelMatrix);m('viewMatrix',[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);m('modelViewMatrix',modelMatrix);m('projectionMatrix',[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
     gl.uniform1f(u('seasonTime'),snap.time);gl.uniform1f(u('gustScale'),snap.strength);gl.uniform2fv(u('vegetationOrigin'),snap.origin)
     let tex=null;if(field){tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,32,32,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(field.bytes));gl.uniform1i(u('vegetationWindField'),0);gl.uniform3fv(u('vegetationWindBounds'),field.bounds);gl.uniform1f(u('vegetationWindBlend'),field.blend)}
     const branchTextures=[];function ftex(unit,name,data,w,h){const t=gl.createTexture();branchTextures.push(t);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,new Float32Array(data));gl.uniform1i(u(name),unit)}ftex(1,'limbOwnerKeys',branch.keys,branch.mask+1,1);ftex(2,'limbPoseValues',branch.values,branch.maxGroups,branch.rows);gl.uniform1ui(u('limbOwnerSalt'),branch.salt);gl.uniform1i(u('limbOwnerMask'),branch.mask);gl.uniform1i(u('limbActive'),branch.active?1:0);
     const feedback=gl.createTransformFeedback(),out=gl.createBuffer();gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,out);gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,N*12,gl.STREAM_READ);gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,out)
     gl.enable(gl.RASTERIZER_DISCARD);gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,N);gl.endTransformFeedback();gl.disable(gl.RASTERIZER_DISCARD)
     const result=new Float32Array(N*3);gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,result);const error=gl.getError();if(error)throw Error('GL '+error)
     gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);gl.deleteTransformFeedback(feedback);gl.deleteBuffer(out);for(const b of buffers)gl.deleteBuffer(b);gl.deleteVertexArray(va);if(tex)gl.deleteTexture(tex);for(const t of branchTextures)gl.deleteTexture(t);gl.deleteProgram(program);gl.deleteShader(vs);gl.deleteShader(fs)
     return Array.from(result)
    },{vertex,positions:Array.from(arrays.positions),bend:Array.from(arrays.bend),limbFlex:arrays.limbFlex?Array.from(arrays.limbFlex):null,limbGroups:Array.from(arrays.limbGroups),branch,instanceMatrix,modelMatrix,snap:{time:snap.time,strength:snap.strength,origin:snap.origin},field:field?{bytes:Array.from(bytes),bounds:snap.field.bounds,blend:snap.field.blend}:null})
    let max=0;for(let j=0;j<arrays.bend.length;j++){const cpu=evaluateVegetationPose(snap,{position:Array.from(arrays.positions.subarray(j*3,j*3+3)),bend:arrays.bend[j],limbFlex:arrays.limbFlex?.subarray(j*4,j*4+4)??null,limbResponse:active&&arrays.limbGroups[j]===g?[dx,dy,dz].map(Math.fround):[0,0,0],...profile,instanceMatrix,modelMatrix});max=Math.max(max,Math.hypot(...cpu.map((a,c)=>a-got[j*3+c])))}
    assert.ok(max<=.00015,JSON.stringify({variant,spatial,space,i,max}))
    rows.push({variant,spatial,space,i,vertices:arrays.bend.length,max})
   }
  }
 }
 console.log('Real GLSL transform feedback parity',JSON.stringify({cases:rows.length,vertices:rows.reduce((n,r)=>n+r.vertices,0),maxM:Math.max(...rows.map(r=>r.max))}))
}finally{await browser.close()}
