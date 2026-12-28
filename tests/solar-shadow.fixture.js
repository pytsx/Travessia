import { climate } from '@travessia/engine'
import { Display, atmosphereDome, sceneLighting, dispose, volume } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

// One native Display, three identical neutral worlds. We freeze camera,
// material, geometry and weather mode. Only period and orbit threshold differ.
export function solarShadowStudy() {
  const width=480,height=270,span=46,quality=1
  const display=new Display(document.createElement('canvas'),{quality,postprocessing:false,fov:42})
  display.adapt=()=>1
  const {gl,cam}=display
  gl.setDrawingBufferSize(width,height,1)
  cam.aspect=width/height;cam.updateProjectionMatrix()
  cam.position.set(7.5,6.8,8.9);cam.lookAt(1.9,0,1.4);cam.updateMatrixWorld()
  const clouds=volume()
  const cases=[
    {id:'old',label:'ANTES · dia 6 min',duration:360,tolerance:1},
    {id:'slow',label:'SÓ RELÓGIO · dia 30 min',duration:1800,tolerance:1},
    {id:'smooth',label:'CANDIDATO · 30 min + passo fino',duration:1800,tolerance:.4},
  ]
  function make(c) {
    const scene=new T.Scene()
    scene.background=new T.Color(0x82929a)
    const sky=atmosphereDome(scene,{clouds,pole:0x829fb2,horizon:0xc4bdab,glow:0xffdfaa,
      cloudDark:0x606c72,cloudLight:0xcfd7d9,starDir:[-.35,.55,-1]})
    const {rig,applyWeather}=sceneLighting(scene,{
      quality,span,range:32,shadowOrbitTolerance:c.tolerance,
      fog:{color:0xb1b5a8,density:.003},
      sunlight:{color:0xffe4b7,intensity:3.1,fill:0xd9e9ff,ground:0x93836d,ambient:.8,strength:0},
      rim:{color:0xffffff,intensity:0,position:[5,4,16]}
    },{sky,quality})
    const floor=new T.Mesh(new T.PlaneGeometry(28,28).rotateX(-Math.PI/2),new T.MeshPhongMaterial({color:0xb3ab90}))
    floor.receiveShadow=true;scene.add(floor)
    const make=(geo,x,y,z,color)=>{
      const mesh=new T.Mesh(geo,new T.MeshPhongMaterial({color}))
      mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=mesh.userData.staticShadow=true;scene.add(mesh);return mesh
    }
    // A three-metre opaque caster, one branch crossbar and a low wall. All
    // fixed geometry; no animated foliage obscures the causal measurement.
    const pole=make(new T.CylinderGeometry(.15,.20,3,20),0,1.5,0,0x64503b)
    make(new T.BoxGeometry(1.3,.18,.18),0,2.25,0,0x64503b)
    make(new T.BoxGeometry(.9,.6,.5),-1,0.3,1.4,0x7b7367)
    let bakes=0
    pole.userData.shadowCull=()=>bakes++
    const clock=climate({hour:9,seed:1912,daySeconds:c.duration});clock.set('clear')
    const prior=new T.Vector3(),baked=new T.Vector3()
    let lastBake=0
    return {...c,scene,sky,rig,applyWeather,clock,prior,baked,
      get bakes(){return bakes},get lastBake(){return lastBake},set lastBake(v){lastBake=v}}
  }
  const worlds=cases.map(make),out=document.createElement('canvas')
  out.width=width*3;out.height=height+88
  const ctx=out.getContext('2d'),previousRoi=[]
  document.body.style.margin='0';document.body.style.background='#15191b'
  document.body.append(out)
  function frame(t){
    const result=[]
    for(const [i,w] of worlds.entries()){
      const state=w.clock.update(t);w.applyWeather(state)
      w.rig.update(t);gl.info.reset();display.present(w.scene)
      const dir=w.sky.uniforms.starDir.value
      w.baked.copy(w.rig.camera.position).sub(w.rig.camera.userData.snap).normalize()
      const tip=v=>new T.Vector2(-3*v.x/v.y,-3*v.z/v.y)
      const changed=w.bakes!==w.lastBake
      const step=w.lastBake&&changed?tip(w.prior).distanceTo(tip(w.baked)):0
      if(changed){w.prior.copy(w.baked);w.lastBake=w.bakes}
      const err=gl.getContext().getError()
      if(err)throw Error('WebGL '+err)
      ctx.fillStyle='#171b1d';ctx.fillRect(i*width,0,width,88)
      ctx.fillStyle=i===2?'#d9eab1':'#f3f4ef';ctx.font='bold 18px sans-serif'
      ctx.fillText(w.label,i*width+12,24)
      ctx.font='14px monospace';ctx.fillStyle='#c8d1d3'
      ctx.fillText(`t ${t.toFixed(2)}s · hora ${state.hour.toFixed(3)} · capturas ${w.bakes}`,i*width+12,47)
      ctx.fillText(`Ponta em cache: ${(-3*w.baked.x/w.baked.y).toFixed(3)} m · passo ${(step*100).toFixed(2)} cm`,i*width+12,69)
      ctx.drawImage(gl.domElement,i*width,88,width,height)
      // Fixed neutral floor region enclosing the actual projected pole shadow.
      // Count display pixels changing across a frame, independent of the
      // geometric tip estimate. Region excludes text, geometry and crosshair.
      const pixels=ctx.getImageData(i*width+210,193,92,92).data
      const priorPixels=previousRoi[i]
      let mae=0,strong=0
      if(priorPixels){
        for(let k=0;k<pixels.length;k+=4){
          const delta=[0,1,2].map(c=>Math.abs(pixels[k+c]-priorPixels[k+c]))
          mae+=delta[0]+delta[1]+delta[2]
          if(Math.max(...delta)>20)strong++
        }
        mae/=92*92*3;strong/=92*92
      }
      previousRoi[i]=pixels
      result.push({id:w.id,t,solar:dir.toArray(),cached:w.baked.toArray(),bakes:w.bakes,
        changed,step,tipError:tip(dir).distanceTo(tip(w.baked)),raster:{mae,strong},calls:gl.info.render.calls,
        geometries:gl.info.memory.geometries,textures:gl.info.memory.textures})
    }
    return {result,png:out.toDataURL('image/png')}
  }
  return {frame,dispose(){for(const w of worlds)dispose(w.scene);clouds.dispose();display.dispose()}}
}
