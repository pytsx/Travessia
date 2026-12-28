import {createVfxFlames} from '@travessia/engine/vfx'

// Same native ambient flame sheets as braziers. This attachment follows the
// real crate's parent transform; the gameplay environment owns heat/damage.
export function createCrateFire(root,art){
  const flame=createVfxFlames(root,[{x:0,y:0,z:0}],'#ff6f1c',{
    name:'Chama orgânica da caixa',dimensions:{width:1.05,height:1.14,baseOffset:0},
  })
  const halo=art.glow(root,'#ff7722',0,.22,0,3.5)
  const presentation={widthScale:1,heightScale:1,opacity:1}
  // The original crate halo/texture remains borrowed. No new point light,
  // particle pool, collision object, textures or independent flame shader.
  root.visible=false
  return {flame,halo,update(t,heat){
    // Accept only resolved gameplay heat; do not invent a burning state.
    const active=Number.isFinite(heat)&&heat>0?Math.min(1,heat):0
    root.visible=active>0
    const width=.65+.35*active,height=active*(1+.19*Math.sin(t*21))
    presentation.widthScale=width;presentation.heightScale=height;presentation.opacity=Math.min(1,active*1.7)
    flame(t,0,presentation)
    halo.material.opacity=.7*active
    halo.scale.set(3.5,3.5*height,1)
  }}
}
