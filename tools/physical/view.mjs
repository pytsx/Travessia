import * as T from 'three'
const $=q=>document.querySelector(q)
const {actor,items}=JSON.parse($('#captures').textContent)
const keys=['A','B'],picker=$('#tabs'),slider=$('#scrub'),stage=$('#stage'),canvas=$('canvas')
const number=(x,k=2)=>x.toFixed(k).replace('.',',')
const phases={controlled:'Estável',stepping:'Passo corretivo',balancing:'Equilíbrio',falling:'Queda',
  resting:'Repouso',rising:'Tentativa de levantar',handoff:'Transferência',supported:'Em apoio',
  unbalanced:'Transferência de peso',unsupported:'Passada'}
const labels={foot:'pé',hand:'mão',lowerarm:'antebraço',upperarm:'braço',pelvis:'pelve',neck:'cabeça',thigh:'coxa',calf:'perna',spine:'tronco'}
const name=id=>labels[id.split('_')[0]]??id
const notes=[
  'A reação dos tornozelos evita a queda em B. O padrão precisa voltar do chão. Esta é uma perturbação pequena em piso plano.',
  'A intenção de andar continua durante o impacto. Observe a soltura do pé livre, a retomada e a penetração inicial acima do limite.',
  'Na rampa, B restabelece o equilíbrio com carga nas duas solas. O pico ainda excede 4 mm.',
  'O corpo experimental encontra as mãos e tenta carregar os pés. A transferência falha e o Rapier mantém a posse.',
  'O corpo precisa reagir também na direção lateral. Em B, a configuração final de apoio ainda não permite levantar.'
]
let current=null,playing=false,last=0,credit=0,theta=1.05,phi=.21,chosen=0,token=0
const camera=new T.PerspectiveCamera(32,1,.04,55),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
const geometry=new T.BufferGeometry()
geometry.setAttribute('position',new T.Float32BufferAttribute(actor.points,3))
geometry.setAttribute('normal',new T.Float32BufferAttribute(actor.normals,3))
geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(actor.joints,4))
geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(actor.weights,4))
geometry.setIndex(actor.indices)
function setup(i){
  const scene=new T.Scene()
  scene.background=new T.Color(0xdde6e9)
  scene.fog=new T.Fog(0xdde6e9,6,17)
  scene.add(new T.HemisphereLight(0xfffbec,0xc6d9ef,1.75))
  const sun=new T.DirectionalLight(0xfff7ed,2.5)
  sun.position.set(4,8,-2)
  sun.castShadow=true
  sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{near:.1,far:22,left:-8,right:8,bottom:-8,top:8})
  sun.shadow.normalBias=.009
  scene.add(sun)
  const floor=new T.Group()
  const plane=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({color:0xbac9cd,roughness:1}))
  plane.rotation.x=-Math.PI/2
  plane.receiveShadow=true
  const grid=new T.GridHelper(32,64,0x748b95,0x92a6ad)
  grid.position.y=.001
  grid.material.transparent=true
  grid.material.opacity=.55
  floor.add(plane,grid)
  scene.add(floor)
  // Each matrix already contains the inverse bind. Use identity bind
  // matrices, and present exactly the solved world transforms.
  const bones=Array.from({length:actor.count},()=>new T.Bone())
  const skin=new T.Skeleton(bones,bones.map(()=>new T.Matrix4()))
  const mesh=new T.SkinnedMesh(geometry,new T.MeshStandardMaterial({color:i?0x07796c:0xa34c23,roughness:.67}))
  mesh.bind(skin,new T.Matrix4())
  mesh.castShadow=mesh.receiveShadow=true
  mesh.frustumCulled=false
  scene.add(mesh)
  return {scene,bones,floor}
}
const scenes=keys.map((_,i)=>setup(i))
const focus=new T.Vector3()
function show(tick){
  if(!current)return
  tick=Math.max(0,Math.min(current.last,tick))
  slider.value=tick
  const w=stage.clientWidth,h=stage.clientHeight,half=w/2
  const pair=keys.map(k=>current[k].measures[tick])
  const distance=Math.max(4.4,3.85*h/half)
  camera.aspect=half/h
  camera.updateProjectionMatrix()
  renderer.setScissorTest(true)
  for(let i=0;i<2;i++){
    const {scene,bones,floor}=scenes[i],key=keys[i],capture=current[key]
    floor.rotation.z=current.grade*Math.PI/180
    focus.fromArray(pair[i][5])
    focus.y=.84+focus.x*Math.tan(floor.rotation.z)
    camera.position.set(Math.sin(theta)*Math.cos(phi),Math.sin(phi),Math.cos(theta)*Math.cos(phi)).multiplyScalar(distance).add(focus)
    camera.lookAt(focus)
    for(let j=0;j<bones.length;j++)bones[j].matrixWorld.fromArray(capture.palette,(tick*actor.count+j)*16)
    renderer.setViewport(i*half,0,half,h)
    renderer.setScissor(i*half,0,half,h)
    renderer.render(scene,camera)
    const [phase,owner,mm,,loads]=pair[i]
    const pressure=owner==='rapier'?[...new Set(loads.map(name))].join(', ')||'sem carga':'locomoção cinemática'
    $('#'+key).innerHTML='<div class="row"><b>'+(phases[phase]??phase)+'</b><span class="mono">'+(mm==null?'KCC':number(mm)+' mm')+'</span></div><small>'+pressure+'</small>'
  }
  $('#clock').textContent='Passo '+tick+' · '+number((tick-current.A.m.hit)/60)+' s'
}
function toggle(b){
  playing=b
  last=performance.now()
  credit=0
  $('#play').textContent=playing?'Pausar':'Reproduzir'
}
async function select(index){
  toggle(false)
  const ticket=++token
  chosen=index
  const target=items[index]
  $('#status').textContent='Carregando…'
  Array.from(picker.children).forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
  for(const k of keys){
    const c=target[k]
    if(!c.palette){
      const bytes=Uint8Array.from(atob(c.bones),x=>x.charCodeAt(0))
      c.palette=new Float32Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      delete c.bones
    }
  }
  if(ticket!==token)return
  current=target
  slider.max=target.last
  $('#status').textContent='O relógio marca zero no impacto. A leitura em milímetros mostra a penetração instantânea.'
  $('#summary').innerHTML=keys.map(k=>{
    const m=current[k].m
    const time=i=>i==null?'—':number((i-m.hit)/60)+' s'
    return '<tr><td>'+k+(k==='A'?' · Padrão':' · Controle ativo')+'</td><td>'+time(m.fall)+'</td><td>'+time(m.back)+'</td><td>'+number(m.peakMm,3)+' mm</td><td>'+number(m.maxPD,1)+' N·m</td><td>'+number(m.head/60)+' s</td></tr>'
  }).join('')
  $('#reading').textContent=notes[chosen]
  show(current.A.m.hit+(index===0?82:24))
}
function resize(){renderer.setSize(stage.clientWidth,stage.clientHeight,false);show(+slider.value)}
items.forEach((d,i)=>{
  const b=document.createElement('button')
  b.textContent=d.title
  b.onclick=()=>select(i)
  picker.append(b)
})
$('#play').onclick=()=>{
  if(!current)return
  if(+slider.value===current.last)show(0)
  toggle(!playing)
}
slider.oninput=()=>{toggle(false);show(+slider.value)}
$('#prev').onclick=()=>{toggle(false);show(+slider.value-1)}
$('#next').onclick=()=>{toggle(false);show(+slider.value+1)}
$('#impact').onclick=()=>{if(current){toggle(false);show(current.A.m.hit)}}
$('#view').onclick=()=>{theta=1.05;phi=.21;show(+slider.value)}
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId))return
  theta-=e.movementX*.009
  phi=Math.min(1.45,Math.max(.05,phi+e.movementY*.008))
  show(+slider.value)
}
function loop(now){
  if(playing&&current){
    credit+=Math.min(300,now-last)*.06*Number($('#speed').value)
    last=now
    const steps=Math.floor(credit)
    credit-=steps
    if(steps)show(+slider.value+steps)
    if(+slider.value===current.last)toggle(false)
  }
  requestAnimationFrame(loop)
}
resize()
window.addEventListener('resize',resize)
select(0).catch(e=>{$('#status').textContent=e.message})
requestAnimationFrame(loop)
