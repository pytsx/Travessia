import * as T from 'three'
// Small, bounded physical volume. One depth-tested native mesh, no sprite,
// texture, shadow, pass, particle or light allocation. The host provides
// source position, radius, gain and existing presentation time.
// Sharing is explicit and local to one presentation owner. The sphere's
// attributes and indices are immutable; every slot keeps its own material,
// transforms, fog uniforms and lifetime. Standalone callers remain private.
const leases=new WeakMap()
export function createVfxEmberOrb({shareGeometryWith=null}={}){
 const lease=shareGeometryWith===null?{geometry:new T.SphereGeometry(1,24,16),users:0}:leases.get(shareGeometryWith)
 if(!lease||(shareGeometryWith&&shareGeometryWith.mesh.geometry!==lease.geometry))throw new TypeError('Invalid live ember geometry owner')
 const geometry=lease.geometry
 const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),orbEye:{value:new T.Vector3()},orbTime:{value:0},orbGain:{value:0}}
 const material=new T.ShaderMaterial({uniforms,fog:true,transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
  vertexShader:`varying vec3 orbPosition;
#include <fog_pars_vertex>
void main(){orbPosition=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
  fragmentShader:`
 varying vec3 orbPosition;uniform vec3 orbEye;uniform float orbTime,orbGain;
 #include <fog_pars_fragment>
 float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
 void main(){
   vec3 ray=normalize(orbPosition-orbEye);
   // Exact chord through unit sphere; no camera-facing polygon.
   float span=max(0.,-2.*dot(orbPosition,ray)),stepM=span/7.;
   float trans=1.;vec3 emission=vec3(0.);
   for(int i=0;i<7;i++){
     vec3 p=orbPosition+ray*(float(i)+.5)*stepM;
     float r=length(p),t=orbTime;
     vec3 q=p*3.8+vec3(sin(t*.9+p.y*3.)*.35,-t*1.22,cos(t*.8+p.x*3.)*.33);
     float turbulence=.64*n3(q)+.36*n3(q*2.37+vec3(t*.3,0.,-t*.22));
     float shape=1.-smoothstep(.48,1.,r+.23*(turbulence-.55));
     float wisp=smoothstep(.35,.76,turbulence)*shape;
     float heat=clamp((1.-r)*.92+wisp*.62+.16*turbulence,0.,1.);
     float opacity=1.-exp(-stepM*shape*(.6+4.5*wisp)*orbGain);
     vec3 c=mix(vec3(.88,.055,.003),vec3(2.05,.76,.018),smoothstep(.23,.76,heat));
     c=mix(c,vec3(2.8,1.96,.40),smoothstep(.85,1.,heat));
     c*=.58+.42*turbulence;emission+=trans*opacity*c;trans*=1.-opacity;
   }
   float alpha=1.-trans;if(alpha<.002)discard;
   gl_FragColor=vec4(emission/max(alpha,.0001),alpha);
   #include <colorspace_fragment>
 #include <fog_fragment>
 }`})
 const mesh=new T.Mesh(geometry,material);mesh.name='VFX · bounded ember volume';mesh.visible=false;mesh.frustumCulled=false;mesh.userData.excludeReflection=true
 mesh.onBeforeRender=(renderer,scene,camera)=>{camera.getWorldPosition(uniforms.orbEye.value);mesh.worldToLocal(uniforms.orbEye.value)}
 let closed=false
 const orb={mesh,update(position,radius,gain,time){
   if(closed||!position?.isVector3||![position.x,position.y,position.z,radius,gain,time].every(Number.isFinite)||radius<0||radius>2||gain<0||gain>1)throw RangeError('Invalid ember volume')
   mesh.visible=gain>0&&radius>0;mesh.position.copy(position);mesh.scale.setScalar(Math.max(radius,1e-5))
   uniforms.orbGain.value=gain;uniforms.orbTime.value=time
 },hide(){mesh.visible=false;uniforms.orbGain.value=0},dispose(){if(closed)return;closed=true;try{mesh.removeFromParent()}finally{leases.delete(orb);try{if(--lease.users===0)geometry.dispose()}finally{material.dispose()}}}}
 lease.users++;leases.set(orb,lease)
 return orb
}
