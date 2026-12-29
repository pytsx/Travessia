import {Sprite,SpriteMaterial,AdditiveBlending,NormalBlending,Color} from 'three'
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
const validColor=c=>c?.isColor===true||(Number.isInteger(c)&&c>=0&&c<=0xffffff)||
  (typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))
const textureId=id=>typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id)&&!(id in Object.prototype)
export function validateVfxTextures(textures={}){
  if(!textures||Object.getPrototypeOf(textures)!==Object.prototype||Object.keys(textures).length>32||
    Object.entries(textures).some(([k,v])=>!textureId(k)||v?.isTexture!==true))throw RangeError('VFX textures')
  return Object.freeze({...textures})
}
// Actual native billboard Sprite, identical material path for static scene
// attachments and graph playback. Texture belongs to the host; only the
// material is owned here. Never load or dispose a texture.
export function createVfxHalo(parent,{texture,color='#ffffff',position={x:0,y:0,z:0},size=1,opacity=.7,blend='additive',aspect=1,depthEnvelope=0}={}){
  if(!parent?.isObject3D||texture?.isTexture!==true||!validColor(color)||!finite(position)||
    !Number.isFinite(size)||size<=0||size>100||!Number.isFinite(opacity)||opacity<0||opacity>1||
    !Number.isFinite(aspect)||aspect<.01||aspect>50||!['alpha','additive'].includes(blend)||
    !Number.isFinite(depthEnvelope)||depthEnvelope<0||depthEnvelope>Math.min(size, size*aspect,4)*.5)throw RangeError('VFX halo')
  const material=new SpriteMaterial({map:texture,color,blending:blend==='alpha'?NormalBlending:AdditiveBlending,
    depthWrite:false,opacity,transparent:true})
  // A local halo can occupy air in front of its emitter, instead of a
  // perfectly flat slice at the emitter centre. Move only its tested depth
  // towards the viewer by the authored, bounded world-space envelope.
  // Preserve the original on-screen footprint, fog distance, texture, blend,
  // and the normal opaque depth test. A nearer wall still occludes the halo.
  if(depthEnvelope>0){
    material.userData.vfxDepthEnvelope=depthEnvelope
    material.onBeforeCompile=shader=>{
      shader.uniforms.vfxDepthEnvelope={value:depthEnvelope}
      shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float vfxDepthEnvelope;')
        .replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
          if(gl_Position.w>0.0){
            vec4 nearHalo=mvPosition;
            nearHalo.z=min(nearHalo.z+vfxDepthEnvelope,-0.001);
            vec4 nearClip=projectionMatrix*nearHalo;
            nearClip.xy=gl_Position.xy*(nearClip.w/gl_Position.w);
            nearClip.z=max(-nearClip.w,nearClip.z);
            gl_Position=nearClip;
          }`)
    }
    material.customProgramCacheKey=()=> 'vfx-halo-depth-envelope-v1'
  }
  const sprite=new Sprite(material);parent.add(sprite)
  sprite.position.copy(position);sprite.scale.set(size,size*aspect,1)
  return sprite
}
export function vfxHalos(scene,capacity,textures,stats){
  const slots=[]
  let used=0
  const white=new Color(0xffffff)
  return {
    prepare(components){
      const first=components.find(c=>c.op==='textureHalo')
      if(first)while(slots.length<capacity){const sprite=createVfxHalo(scene,{texture:textures[first.texture],color:white});sprite.name='VFX textured halo';sprite.visible=false;slots.push(sprite)}
      return slots.length
    },
    begin(){used=0;stats.halos=0;for(const slot of slots)slot.visible=false},
    push(c,p,size,opacity){
      const texture=textures[c.texture]
      if(!texture)throw RangeError('Missing VFX texture '+c.texture)
      if(used>=capacity){stats.droppedHalos++;return}
      let sprite=slots[used]
      if(!sprite){sprite=createVfxHalo(scene,{texture,color:white});slots.push(sprite);sprite.name='VFX textured halo'}
      const material=sprite.material,blending=c.blend==='alpha'?NormalBlending:AdditiveBlending
      if(material.map!==texture||material.blending!==blending){material.map=texture;material.blending=blending;material.needsUpdate=true}
      material.color.copy(c.color);material.opacity=opacity
      sprite.position.copy(p);sprite.scale.set(size,size*c.aspect,1);sprite.visible=true
      used++;stats.halos++
    },
    end(){stats.drawCalls+=used},
    dispose(){for(const sprite of slots){sprite.removeFromParent();sprite.material.dispose()}slots.length=0}
  }
}
