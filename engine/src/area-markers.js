// Visual projection only. Host provides accepted marker identity, location,
// radius and progress; no knowledge of spells, damage, clock or physics.
import * as T from 'three'
const finite=Number.isFinite
const assert=(ok,detail)=>{if(!ok)throw new RangeError('Area marker: '+detail)}
export function projectedAreaMarker(field,{
  shape='disc',x,z,radius,innerRadius=0,segments=64,rings=20,clearance=.105,color
}){
  assert(field&&typeof field.height==='function','height')
  const liquid=field.depth!=null||field.surface!=null
  assert(!liquid||(typeof field.depth==='function'&&typeof field.surface==='function'),'liquid adapter')
  assert([x,z,radius,innerRadius,clearance].every(finite)&&Math.abs(x)<=10000&&Math.abs(z)<=10000&&radius>0&&radius<=1000&&
    ['disc','ring'].includes(shape)&&innerRadius>=0&&innerRadius<radius&&(shape==='disc'?innerRadius===0:innerRadius>0)&&
    Number.isInteger(segments)&&segments>=3&&segments<=128&&Number.isInteger(rings)&&rings>=1&&rings<=64&&
    clearance>=0&&clearance<=1&&Number.isInteger(color)&&color>=0&&color<=0xffffff,'profile')
  const geo=new T.RingGeometry(innerRadius,radius,segments,rings)
  try{
    geo.rotateX(-Math.PI/2)
    const p=geo.attributes.position
    for(let k=0;k<p.count;k++){
      const wx=x+p.getX(k),wz=z+p.getZ(k)
      let y=field.height(wx,wz)
      if(liquid&&field.depth(wx,wz)>0)y=Math.max(y,field.surface(wx))
      assert(finite(y),'projection height')
      p.setY(k,y+clearance)
    }
    // Preserve native UV, shader and static projection; no scale animation.
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{charge:{value:0},danger:{value:new T.Color(color)}},
      vertexShader:`varying vec2 radial;
    void main(){
      radial=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader:`varying vec2 radial;
    uniform float charge;
    uniform vec3 danger;
    void main(){
      float d=length(radial);
      float strength=d>.965?1.:(d<charge?.38:.055);
      gl_FragColor=vec4(danger,strength);
      #include <colorspace_fragment>
    }`,
    })
    const marker=new T.Mesh(geo,mat)
    marker.position.set(x,0,z)
    return marker
  }catch(error){geo.dispose();throw error}
}
// Explicit source identity. The host owns lifetime/progress; marker geometry
// is immutable for that identity and reused until removed. Layer owns and
// disposes its meshes once. No parallel simulation, timers or damage.
export function createAreaMarkerLayer(scene){
  const currentScene=typeof scene==='function'?scene:()=>scene
  assert(currentScene()&&typeof currentScene().add==='function','scene')
  const markers=new Map()
  function remove(item){
    const marker=markers.get(item)
    if(!marker)return
    markers.delete(item)
    marker.removeFromParent();marker.geometry.dispose();marker.material.dispose()
  }
  return {
    get size(){return markers.size},
    get:item=>markers.get(item),
    values:()=>markers.values(),
    sync(items,{create,progress}){
      assert(Array.isArray(items)&&typeof create==='function'&&typeof progress==='function','sync')
      const alive=new Set(items)
      for(const item of markers.keys())if(!alive.has(item))remove(item)
      for(const item of alive){
        const value=progress(item)
        assert(finite(value),'progress')
        let marker=markers.get(item)
        if(!marker){const owner=currentScene();assert(owner&&typeof owner.add==='function','scene');marker=create(item);owner.add(marker);markers.set(item,marker)}
        marker.material.uniforms.charge.value=value
      }
    },
    clear(){for(const item of markers.keys())remove(item)}
  }
}
