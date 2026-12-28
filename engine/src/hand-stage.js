// Shared by the Studio tab and the standalone offline fixture. Capture
// the two native baselines before applying the same score to either one.
import * as T from './three.js'
import { humanRig, humanMotion, humanFeatures, fittedOutfit, firstPersonViewmodel } from './humans.js'

export function handStage(screen, source) {
  const renderer = new T.WebGLRenderer({antialias:true})
  renderer.setPixelRatio(1)
  renderer.setScissorTest(true)
  screen.replaceChildren(renderer.domElement)
  const gait = {speed:0,move:0,run:0,phase:0,bank:0}
  const scene = new T.Scene()
  scene.background = new T.Color(0x23323a)
  const key = new T.DirectionalLight(0xffedd8,2.5)
  key.position.set(1.6,3,4)
  const rim = new T.DirectionalLight(0xc8ebff,1.4)
  rim.position.set(-2,2,-1)
  scene.add(key,rim,new T.HemisphereLight(0xd8ebff,0xc3a58c,1.65))
  const rig = humanRig(scene,source.body)
  fittedOutfit(rig,source.body,{
    coat:new T.Color(0x305a69), trousers:new T.Color(0x262e40),
    skin:new T.Color(0xb78364), shoes:new T.Color(0x29252b),
  })
  humanFeatures(rig,source.body,[])
  const motion = humanMotion(rig,source.clips,{keys:['idle']})
  const view = firstPersonViewmodel(rig,source.clips)
  view.scene.background = new T.Color(0x192832)
  const camera = new T.PerspectiveCamera(38,1,.03,10)
  const size = new T.Vector2()
  let disposed=false
  return {
    world:rig.bones, first:view.bones,
    render(apply, {focus=0, detail=false, angle=0,lookDown=false}={}) {
      if(disposed)return
      const width = Math.max(320,Math.min(1920,Math.floor(screen.clientWidth/2)*2))
      const height = Math.max(160,Math.floor(width*.46))
      renderer.getSize(size)
      if(size.x!==width||size.y!==height)renderer.setSize(width,height,false)
      camera.aspect=width/2/height
      const distance=detail?.62:1.24
      camera.position.set(focus+Math.sin(angle)*distance,detail?1.69:1.72,.35+Math.cos(angle)*distance)
      camera.lookAt(focus,detail?1.485:1.43,.35)
      camera.updateProjectionMatrix()
      view.resize(camera.aspect)
      view.camera.lookAt(0,lookDown?1.48:1.64,.4)
      motion.sample({idle:1},0,null)
      rig.root.updateWorldMatrix(true,true)
      view.capture(0,gait,{},false)
      apply()
      rig.root.updateWorldMatrix(true,true)
      view.root.updateWorldMatrix(true,true)
      renderer.setViewport(0,0,width/2,height)
      renderer.setScissor(0,0,width/2,height)
      renderer.render(view.scene,view.camera)
      renderer.setViewport(width/2,0,width/2,height)
      renderer.setScissor(width/2,0,width/2,height)
      renderer.render(scene,camera)
    },
    dispose() {
      if(disposed)return
      disposed=true
      // This renderer owns a transient canvas. Retire it from the compositor
      // before releasing resources and intentionally losing its context.
      renderer.domElement.remove()
      view.dispose()
      scene.traverse(node=>{
        if(!node.isMesh)return
        node.geometry.dispose()
        for(const material of [node.material].flat())material.dispose()
      })
      rig.skeleton.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
