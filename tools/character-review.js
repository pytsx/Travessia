import * as T from 'three'
import { actors, humanRig, humanFeatures, fittedOutfit, landMotion } from '../engine/src/humans.js'
window.ready = (async () => {
  const data = await actors()
  const renderer = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  document.body.style.margin='0'
  document.body.appendChild(renderer.domElement)
  renderer.setSize(1400,800)
  renderer.setScissorTest(true)
  const camera = new T.OrthographicCamera(-0.70,0.70,1,-1,0.1,12)
  const colors = {coat:0x386586,trousers:0x313746,skin:0xbf9277,shoes:0x211f23}
  for (const [row,source] of [data.man,data.woman].entries()) {
    for (const [column,speed] of [0,1.4,4.5,1.4,0].entries()) {
      const scene = new T.Scene()
      scene.background = new T.Color(0xe3e6ea)
      const light = new T.DirectionalLight(0xfff6e8,2.4)
      light.position.set(3,5,4)
      scene.add(light,new T.HemisphereLight(0xffffff,0xadaabe,1.5))
      const rig = humanRig(scene,source)
      const mesh = fittedOutfit(rig,source,Object.fromEntries(Object.entries(colors).map(([k,v])=>[k,new T.Color(v)])))
      if (!mesh.geometry.attributes.position.array.every((v,i)=>v===Math.fround(source.points[i])))
        throw Error('The suit modified the source mesh')
      humanFeatures(rig,source,[])
      const motion = landMotion(rig,data.clips,()=>0)
      for(let frame=0;frame<60;frame++){
        const time=frame/60
        rig.root.position.z=time*speed
        motion.pose(1/60,time,{x:0,z:time*speed,moving:speed,grounded:true,yaw:0})
      }
      const angle = [0,0.6,1.57,-1.57,Math.PI][column]
      const z = rig.root.position.z
      camera.position.set(Math.sin(angle)*5,0.9,z+Math.cos(angle)*5)
      camera.lookAt(0,0.9,z)
      renderer.setViewport(280*column,400*(1-row),280,400)
      renderer.setScissor(280*column,400*(1-row),280,400)
      renderer.render(scene,camera)
    }
  }
})()
