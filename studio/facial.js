// Shared portrait renderer for the unified facial document editor.
import * as T from '@travessia/engine/three'
import { dispose } from '@travessia/engine/graphics'
import { humanCharacter, fittedOutfit } from '@travessia/engine/humans'
import { createFacialPresentation } from '@travessia/engine/facial'
import { actorSpec } from './world.js'
import { canvasBackbuffer } from './canvas-size.js'

export function portrait(display, library, model, whole, angleValue) {
  const scene = new T.Scene()
  scene.background = new T.Color(0x24313e)
  const light = new T.DirectionalLight(0xffefdb,2.1)
  light.position.set(3,4,5)
  const rim = new T.DirectionalLight(0xccecff,2.8)
  rim.position.set(-3,2,-3)
  scene.add(light,rim,new T.HemisphereLight(0xfffafa,0xc1cee6,1.5))
  const rig = humanCharacter(scene,library,actorSpec,{model,closeup:true})
  const skin = new T.Color(model==='woman'?0xd7a17d:0xc58b66), hair = new T.Color(0x342328)
  fittedOutfit(rig,rig.source,{skin,hair,coat:new T.Color(0x266478),
    trousers:new T.Color(0x243746),shoes:new T.Color(0x211f23),fullHead:whole})
  const features = rig.face({hair,skin:whole ? undefined : skin})
  const face = createFacialPresentation(features,{autoBlink:false})
  const y = rig.source.eyes[0][1]-.012
  const {gl,cam} = display
  const resizeBuffer=canvasBackbuffer(gl)
  return {
    face,
    render() {
      const w = gl.domElement.clientWidth, h = gl.domElement.clientHeight
      if (!w || !h) return
      const resized=resizeBuffer(w,h)
      if(resized||cam.aspect!==w/h){cam.aspect=w/h;cam.updateProjectionMatrix()}
      const angle = angleValue()*Math.PI/180, distance = .69/Math.min(1,cam.aspect)
      cam.position.set(Math.sin(angle)*distance,y+.018,Math.cos(angle)*distance)
      cam.lookAt(0,y,0)
      gl.clear()
      gl.render(scene,cam)
    },
    dispose() { face.dispose(); dispose(scene) },
  }
}
