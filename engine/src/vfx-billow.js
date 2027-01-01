// Organic smoke appearance for the existing VFX emitter pool. A tiny
// deterministic alpha atlas is generated once per batch, no asset load,
// no procedural noise evaluation per pixel and no scene-color sampling.
import * as T from 'three'
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
function hash(x,y,seed){let h=Math.imul(x+101,0x9e3779b1)^Math.imul(y+79,0x85ebca6b)^Math.imul(seed+31,0xc2b2ae35);h=Math.imul(h^(h>>>16),0x7feb352d);return ((h^(h>>>15))>>>0)/4294967296}
function noise(x,y,seed){
 const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy,a=u*u*(3-2*u),b=v*v*(3-2*v)
 const f=hash(ix,iy,seed)*(1-a)+hash(ix+1,iy,seed)*a,g=hash(ix,iy+1,seed)*(1-a)+hash(ix+1,iy+1,seed)*a
 return f*(1-b)+g*b
}
export function billowAlphaAtlas(){
 const tile=128,width=tile*2,data=new Uint8Array(width*width)
 for(let variant=0;variant<4;variant++){
  const lobes=Array.from({length:8},(_,i)=>({
   x:(hash(i,0,variant)-.5)*.95,y:(hash(i,1,variant)-.5)*.95,
   r:.25+hash(i,2,variant)*.34,w:.48+hash(i,3,variant)*.52,
  }))
  // Overlapping irregular billows with smooth envelope and soft internal
  // holes. A guard band of transparent texels prevents atlas tile bleeding.
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
   const px=(x+.5)/tile*2-1,py=(y+.5)/tile*2-1
   const nx=px+.16*(noise(px*3+17,py*3,variant+11)-.5),ny=py+.16*(noise(px*3,py*3+13,variant+23)-.5)
   let density=0
   for(const l of lobes){const dx=nx-l.x,dy=ny-l.y;density+=l.w*Math.exp(-(dx*dx+dy*dy)/(l.r*l.r))}
   const fine=.60*noise(nx*4+21,ny*4+3,variant+4)+.28*noise(nx*9,ny*9,variant+9)+.12*noise(nx*19,ny*19,variant+17)
   const edge=1-smooth(.66,.97,Math.hypot(px,py))
   const body=smooth(.07,.95,density*(.4+fine*1.05))
   const alpha=edge*body*(.60+.40*fine)
   const tx=(variant%2)*tile+x,ty=Math.floor(variant/2)*tile+y
   data[ty*width+tx]=Math.round(clamp(alpha)*255)
  }
 }
 return {data,width,tile}
}

// The atlas bytes are already immutable and shared. Keep one native Three
// Source for them so identical sampler settings can also share one renderer
// allocation. Each batch still owns its own Texture/material/dispose event.
let sharedAtlasData, sharedAtlasSource
export function billowBatch(capacity){
 if(!Number.isInteger(capacity)||capacity<1||capacity>8192)throw RangeError('billow capacity')
 const atlasData=sharedAtlasData??=billowAlphaAtlas()
 const atlas=new T.DataTexture(atlasData.data,atlasData.width,atlasData.width,T.RedFormat,T.UnsignedByteType)
 atlas.name='VFX organic smoke alpha atlas';atlas.colorSpace=T.NoColorSpace
 atlas.minFilter=T.LinearFilter;atlas.magFilter=T.LinearFilter;atlas.generateMipmaps=false;atlas.needsUpdate=true
 // Mark this texture before attaching the shared Source: a new batch should
 // not advance the version of an unchanged atlas already resident elsewhere.
 if(sharedAtlasSource)atlas.source=sharedAtlasSource
 else sharedAtlasSource=atlas.source
 const geometry=new T.InstancedBufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));geometry.setIndex([0,1,2,2,1,3])
 const stride=10,data=new Float32Array(capacity*stride),buffer=new T.InstancedInterleavedBuffer(data,stride).setUsage(T.DynamicDrawUsage)
 for(const [name,offset,count] of [['centerRadius',0,4],['tint',4,4],['seedAge',8,2]])geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,count,offset))
 const material=new T.ShaderMaterial({
  name:'VFX · Organic smoke billow',transparent:true,depthTest:true,depthWrite:false,blending:T.NormalBlending,fog:true,
  uniforms:T.UniformsUtils.merge([T.UniformsLib.fog,{atlas:{value:null}}]),
  vertexShader:`
   attribute vec4 centerRadius,tint;
   attribute vec2 seedAge;
   varying vec4 shade;
   varying vec2 uvPuff,uvTile;
   #include <fog_pars_vertex>
   void main(){
    vec4 mvPosition=modelViewMatrix*vec4(centerRadius.xyz,1.);
    // Slow deterministic curl, variant retained for the lifetime of each
    // particle; no position hash that could flicker from frame to frame.
    float phase=seedAge.x*15.71+seedAge.y*.42;
    float co=cos(phase),si=sin(phase);
    uvPuff=(mat2(co,-si,si,co)*position.xy)*.5+.5;
    float tile=floor(fract(seedAge.x*17.13)*4.);
    uvTile=vec2(mod(tile,2.),floor(tile/2.));
    shade=tint;
    mvPosition.xy+=position.xy*centerRadius.w;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
   }`,
  fragmentShader:`
   uniform sampler2D atlas;
   varying vec4 shade;
   varying vec2 uvPuff,uvTile;
   #include <fog_pars_fragment>
   void main(){
    if(min(uvPuff.x,uvPuff.y)<=0.||max(uvPuff.x,uvPuff.y)>=1.)discard;
    float density=texture2D(atlas,(uvTile+uvPuff)*.5).r;
    float alpha=shade.a*density;
    if(alpha<.002)discard;
    gl_FragColor=vec4(shade.rgb,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
   }`,
 })
 material.uniforms.atlas.value=atlas
 let materialReleased=false,geometryReleased=false,closed=false
 material.addEventListener('dispose',()=>{if(!materialReleased)atlas.dispose();materialReleased=true})
 geometry.addEventListener('dispose',()=>{geometryReleased=true})
 const mesh=new T.Mesh(geometry,material);mesh.name='VFX · Organic smoke';mesh.frustumCulled=false;mesh.userData.excludeReflection=true
 geometry.instanceCount=0
 const stats={count:0,dropped:0,capacity}
 return {mesh,stats,point(at,radius,color,opacity=1,seed=.8,age=0){
   if(stats.count===capacity){stats.dropped++;return false}
   const i=stride*stats.count++
   data[i]=at.x;data[i+1]=at.y;data[i+2]=at.z;data[i+3]=radius
   data[i+4]=color.r;data[i+5]=color.g;data[i+6]=color.b;data[i+7]=opacity;data[i+8]=seed;data[i+9]=age;return true
  },begin(){stats.count=stats.dropped=0},end(){geometry.instanceCount=stats.count;buffer.clearUpdateRanges();if(stats.count){buffer.addUpdateRange(0,stats.count*stride);buffer.needsUpdate=true}},
  dispose(){if(closed)return;closed=true;mesh.removeFromParent();if(!geometryReleased)geometry.dispose();if(!materialReleased)material.dispose()}}
}
