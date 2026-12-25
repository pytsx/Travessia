import * as T from 'three'
import {group,PI} from './arte.js'
import {ground,clamp} from './mundo.js'

const gilded='@#e3aa53', iron='@#566275',leather='#38251f',ink='#181b25'
function sword(a,p,hero=false){
  const root=group(p)
  const mesh=a.mesh.bind(a,root)
  mesh('rod',leather,0,-.134,0,.03,.28,.03)
  mesh('diamond',gilded,0,-.288,0,.057,.078,.053)
  for(let i=0;i<6;i++)mesh('rod',gilded,0,-.033-i*.04,0,.032,.007,.032)
  for(const s of [-1,1]){
    a.beam(root,[0,0,0],[.173*s,.042,0],.027,gilded)
    a.beam(root,[.155*s,.034,0],[.234*s,.116,0],.024,gilded,'spike')
    mesh('diamond',gilded,s*.145,.042,0,.029,.049,.032)
    a.panel(root,[[0,.024,.019],[.056*s,.08,0],[.037*s,.81,0],[0,1.07,0]],s===1?'@#e0ecf1':'@#849aab')
    a.panel(root,[[.056*s,.08,0],[.048*s,.14,.006],[.03*s,.8,.005],[0,1.07,0],[.037*s,.81,0]],'!#e7faff')
    a.panel(root,[[0,.016,-.02],[.056*s,.08,0],[.037*s,.81,0],[0,1.07,0]],iron)
  }
  mesh('diamond',gilded,0,.023,.012,.081,.115,.036)
  mesh('diamond','!#f96824',0,.025,.05,.03,.044,.018)
  if(hero){
    a.glow(root,'#ff792a',0,.03,.064,.26)
    for(let j=0;j<6;j++)mesh('box','!#f6c778',0,.168+j*.055,.018-j*.0008,.015,.015,.002).rotation.z=PI*.25
    mesh('box',gilded,0,.31,.015,.004,.49,.004)
  }
  return root
}
export function hands(a,scene){
  const right=group(scene),left=group(scene),blade=sword(a,right,true)
  const mesh=a.mesh.bind(a)
  for(const s of [1,-1]){
    const h=s===1?right:left
    const arm=group(h,0,-.15,0)
    arm.rotation.x=-.98;arm.rotation.z=.33*s
    mesh(arm,'limb','#61221c',0,-.35,0,.104,.4,.1)
    mesh(arm,'limb',iron,0,-.16,0,.092,.25,.085)
    for(const y of [-.054,-.226,-.289])mesh(arm,'rod',gilded,0,y,0,y>-.07?.068:.091,.016,y>-.07?.068:.091)
    mesh(arm,'diamond',gilded,0,-.18,.07,.035,.096,.014)
    mesh(h,'ball',leather,0,-.096,-.004,.064,.092,.045)
    mesh(h,'ball',iron,0,-.104,.024,.061,.069,.031)
    mesh(h,'diamond',gilded,0,-.104,.053,.034,.054,.007)
    for(let n=-1;n<2;n++)mesh(h,'limb',gilded,n*.021,-.092,.051,.003,.094,.003).rotation.z=-n*.16
    for(let j=0;j<4;j++){
      const x=s===1?-.019:(j-1.48)*.031
      const finger=group(h,x,s===1?-.053-j*.032:-.054+Math.sin(j)*.008,.029)
      finger.rotation.z=s===1?-1.51:(1.55-j)*.28
      finger.rotation.x=s===1?.05:-.5
      mesh(finger,'ball',leather,0,.019,0,.018,.039,.02)
      mesh(finger,'ball',iron,0,.03,.007,.017,.029,.018)
      mesh(finger,'rod',gilded,0,.031,.007,.018,.004,.018)
      mesh(finger,'ball',iron,0,.073,-.007,.014,.026,.015).rotation.x=-.58
      mesh(finger,'limb',leather,0,.066,-.008,.015,.056,.016).rotation.x=-.62
      mesh(finger,'rod',gilded,0,.05,0,.016,.006,.017).rotation.x=-.62
    }
    mesh(h,'ball',leather,s*.05,-.061,.036,.027,.063,.024).rotation.z=-s*.6
  }
  const orb=group(left,0,.108,-.035)
  mesh(orb,'diamond','!#ffbf5e',0,0,0,.032,.052,.032)
  for(let i=0;i<2;i++)mesh(orb,'ring','!#ffc071',0,0,0,.074+i*.019).rotation.x=i*1.41
  a.glow(orb,'#ff5c19',0,0,0,.5,.9)
  return (p,t)=>{
    const bob=Math.sin(p.cycle)*Math.min(.017,p.moving*.004),cast=Math.max(0,Math.sin(Math.max(0,p.cast)*7))
    const swing=p.swing>0?Math.sin((.39-p.swing)*PI/.39):0, s=p.combo===1?-1:1
    right.position.set(.352-swing*.49-(p.shield?.35:0),-.239+bob-swing*.032+(p.shield?.1:0),-.59-swing*.16)
    right.rotation.set(-.82-swing*.63,.15,-.27+Math.sin(t*1.7)*.02+swing*1.14*s+(p.shield?1.63:0))
    blade.rotation.y=-.2
    left.position.set(-.344+cast*.13,-.208-bob+cast*.1+Math.sin(t*2)*.005,-.548-cast*.22)
    left.rotation.set(-.3-cast*.81,.18,-.22)
    orb.rotation.set(t*1.4,t*.97,t*.5);orb.scale.setScalar((p.mana<12?.42:1)+cast*.62)
  }
}
function beast(a,root,m){
  const coat=m.kind==='leão'?'#8e4625':m.kind==='loba'?'#525466':'#83573b'
  const mesh=a.mesh.bind(a),legs=[]
  const body=group(root,0,.78,0)
  mesh(body,'ball',coat,0,0,0,.39,.448,.81)
  mesh(body,'ball',coat,0,.13,.47,.44,.51,.52)
  const head=group(body,0,.35,.82)
  mesh(head,'ball',coat,0,0,0,.34,.33,.36)
  if(m.kind==='leão')for(let j=0;j<14;j++){
    const t=j*PI/7
    mesh(head,'rock','#46201b',Math.sin(t)*.33,Math.cos(t)*.37,-.16,.19,.27,.19).rotation.z=-t
  }
  mesh(head,'ball',coat,0,-.09,.284,.204,.15,.248)
  mesh(head,'ball',ink,0,-.066,.478,.109,.073,.072)
  const jaw=mesh(head,'ball','#301c1b',0,-.236,.252,.167,.076,.224)
  for(const s of [-1,1]){
    mesh(head,'spike',coat,s*.19,.31,0,.136,.33,.117).rotation.z=-s*.3
    mesh(head,'small','!#ff8429',s*.154,.045,.287,.073,.042,.036).rotation.z=s*.23
    a.glow(head,'#ff4817',s*.154,.045,.344,.51)
    mesh(head,'spike','#fff0c8',s*.137,-.225,.367,.037,.17,.03).rotation.x=PI
    for(const z of [-.48,.51]){
      const leg=group(body,.228*s,-.02,z)
      mesh(leg,'ball',coat,0,-.114,0,.17,.28,.19)
      a.beam(leg,[0,-.26,0],[0,-.7,.06],.117,ink)
      mesh(leg,'ball',ink,0,-.69,.113,.13,.094,.186)
      legs.push(leg)
    }
    if(m.kind==='onça')for(let j=0;j<12;j++)mesh(body,'small',ink,.36*s,Math.sin(j*2)*.14,(j-5)*.083,.026,.045,.048)
  }
  const tail=group(body,0,.02,-.63)
  a.beam(tail,[0,0,0],[0,.32,-.94],.077,coat)
  return (t,swing,step)=>{
    legs.forEach((l,j)=>l.rotation.x=step*(j===0||j===3?1:-1))
    tail.rotation.y=Math.sin(t*3)*.5
    head.rotation.x=Math.sin(t*2)*.08+swing*.5
    jaw.position.y=-.25-swing*.13
    body.position.y=.8+Math.abs(step)*.08+(m.wind>0?-.15:0)
    body.position.z=swing*.4
  }
}
function face(a,head,id){
  // Surface profile with rounded temples, brows, mouth, chin and protruding nose.
  const geo=new T.PlaneGeometry(1,1,26,30),pos=geo.attributes.position
  for(let j=0;j<pos.count;j++){
    const u=pos.getX(j)*2,v=pos.getY(j)*2
    const nose=.032*Math.exp(-u*u*73-(v-.054)**2*12)
    const brow=.009*Math.exp(-((v-.41)**2)*65)
    const lip=.012*Math.exp(-((v+.35)**2)*86-u*u*5)
    pos.setXYZ(j,u*.151*(1-.28*v*v),v*.165,.168*Math.sqrt(Math.max(.01,1-u*u))*(1-.42*v*v)+nose+brow+lip)
  }
  geo.computeVertexNormals()
  const tex=a.tex.cast[id]
  const material=new T.MeshPhongMaterial({map:tex,emissiveMap:tex,emissive:0x666666,shininess:9,specular:0x141210})
  return a.mesh(head,geo,material,0,0,.034)
}
function humanoid(a,root,m){
  const enemy=m.kind!=='friend',id=enemy?5:m.face
  const robe=['#243e56','#f0debe','#482c26','#741929','#f0e7d4','#371825'][id]
  const trim=enemy?'@#8c603f':gilded
  const armor=enemy?'@#3d4354':robe
  const body=group(root,0,.94,0),head=group(body,0,.758,.035),legs=[],arms=[]
  const mesh=a.mesh.bind(a)
  mesh(body,'limb',robe,0,-.216,0,.333,.636,.278)
  mesh(body,'limb',armor,0,.302,0,.332,.57,.208).rotation.z=PI
  mesh(body,'ball',robe,0,.535,0,.366,.142,.229)
  for(const y of [.06,.113])mesh(body,'rod',trim,0,y,0,.271,.034,.215)
  mesh(body,'diamond',trim,0,.11,.222,.086,.098,.029)
  mesh(body,'diamond',trim,0,.435,.212,.067,.088,.025)
  mesh(body,'diamond',enemy?'!#ff6b2b':'!#8ee5ff',0,.44,.235,.03,.047,.014)
  const cloak=group(body,0,.55,-.12)
  mesh(cloak,'limb',robe,0,-.625,-.128,.423,1.38,.155).rotation.x=.197
  for(const s of [-1,1]){
    a.beam(body,[s*.249,.52,.12],[0,.4,.22],.022,trim,'rod')
    a.beam(body,[s*.136,.09,.188],[s*.204,-.534,.22],.022,trim,'rod')
    const leg=group(root,.145*s,.846,0)
    mesh(leg,'limb',ink,0,-.201,0,.118,.4,.109)
    mesh(leg,'limb',leather,0,-.595,0,.108,.419,.09)
    mesh(leg,'ball',iron,0,-.413,.083,.086,.126,.043)
    mesh(leg,'ball',leather,0,-.77,.063,.109,.086,.197)
    legs.push(leg)
    const arm=group(body,s*.316,.462,0)
    mesh(arm,'ball',armor,0,-.032,0,.155,.201,.165)
    mesh(arm,'rod',trim,0,-.115,0,.147,.031,.16)
    mesh(arm,'rod',robe,0,-.208,0,.106,.258,.112)
    const fore=group(arm,0,-.315,0)
    mesh(fore,'limb',enemy?iron:robe,0,-.14,0,.114,.29,.102).rotation.x=PI
    mesh(fore,'rod',trim,0,-.245,0,.109,.037,.104)
    mesh(fore,'ball',leather,0,-.344,0,.087,.116,.079)
    fore.rotation.x=-.61
    if(s===-1){
      if(enemy&&!m.ranged){
        const blade=sword(a,fore)
        blade.position.set(0,-.34,.06);blade.rotation.x=1.65;blade.rotation.z=.23
      }else{
        const staff=group(fore,0,-.35,.035)
        staff.rotation.x=.88
        mesh(staff,'rod',leather,0,.15,0,.026,1.96,.026)
        mesh(staff,'ring',trim,0,1.19,0,.127)
        mesh(staff,'diamond',enemy?'!#ff5629':'!#ffe389',0,1.19,0,.068,.115,.07)
        a.glow(staff,enemy?'#ff4917':'#ffd568',0,1.19,0,.64)
      }
    }
    arms.push(arm)
    mesh(head,'ball',robe,s*.135,-.03,-.013,.053,.202,.163)
    if(enemy){
      a.beam(head,[.129*s,.065,0],[s*.314,.47,-.14],.081,trim,'spike')
      a.glow(head,'#ff4514',s*.049,.041,.216,.137)
      for(let j=0;j<(m.boss?4:2);j++)a.beam(arm,[0,.048,j*.041],[s*.195,.32+j*.06,-.12+j*.018],.06,iron,'spike')
    }
  }
  mesh(head,'ball',robe,0,.012,-.012,.193,.231,.19)
  const edge=mesh(head,'band',trim,0,.016,.065,.165,.19,.139)
  edge.rotation.x=-.095
  for(const s of [-1,1]){
    a.beam(body,[s*.13,.65,.158],[s*.215,.5,.153],.047,robe,'rod')
    a.beam(body,[s*.23,.52,.116],[s*.08,.13,.21],.024,trim,'rod')
    for(let n=0;n<3;n++)mesh(body,'ball',trim,s*(.205-n*.036),.46-n*.08,.155+n*.022,.017)
  }
  if(!enemy){
    mesh(body,'limb',robe,0,-.34,0,.365,.82,.275)
    mesh(body,'rod',trim,0,-.742,0,.367,.018,.278)
  }
  const mask=face(a,head,id)
  const verts=mask.geometry.attributes.position
  const initial=verts.array.slice()
  const lips=[]
  for(let k=0;k<verts.count;k++){
    const x=verts.getX(k),y=verts.getY(k)
    if(Math.abs(x)<.062&&y<-.038&&y>-.108)lips.push([k,Math.exp(-x*x*820-(y+.069)**2*3300)])
  }
  const halo=mesh(head,'ring',enemy?'!#ff6825':'!#f7cd6e',0,.09,-.17,m.boss?.377:.249)
  halo.visible=!enemy||m.boss
  if(m.boss){
    for(const s of [-1,1])for(let j=0;j<8;j++)
      a.beam(body,[s*.27,.44,-.17],[s*(.7+j*.106),1.42-j*.196,-.62],.1,j%2?iron:trim,'spike')
    mesh(head,'spike',trim,0,.31,0,.068,.42,.065)
  }
  return (t,swing,step,speaking)=>{
    if(!enemy){
      const speech=speaking?.0036*(1+Math.sin(t*24)*Math.cos(t*4)):0
      for(const [k,weight] of lips)verts.setY(k,initial[k*3+1]-speech*weight)
      verts.needsUpdate=true
    }
    const breath=Math.sin(t*2.65+m.x)*.013
    body.position.y=.945+breath+Math.abs(step)*.041
    body.rotation.x=m.wind>0?-.22:swing*.29
    body.rotation.y=swing*-.46
    head.rotation.y=Math.sin(t*1.59+(m.id||0))*.082
    head.rotation.x=(speaking?.067*Math.sin(t*8):breath*2)+swing*.16
    cloak.rotation.x=.15+Math.sin(t*2.2)*.063+Math.abs(step)*.21
    arms[0].rotation.x=m.wind>0?-2.3:-.26-step*.38-swing*1.16
    arms[1].rotation.x=step*.45-(speaking?.63+Math.sin(t*3)*.22:.05)
    arms[0].rotation.z=-.22;arms[1].rotation.z=.19
    legs[0].rotation.x=step;legs[1].rotation.x=-step
  }
}
export function model(scene,a,m,i){
  const root=group(scene), body=group(root)
  const size=m.boss?2.03:m.kind==='leão'?1.24:1
  body.scale.setScalar(size)
  if(!m.beast)body.scale.x*=m.kind==='friend'?(m.face===1||m.face===3?.72:.81):.91
  const animate=m.beast?beast(a,body,m):humanoid(a,body,m)
  const shadow=a.mesh(root,new T.PlaneGeometry(2.25,2.25),new T.MeshBasicMaterial({
    color:0x040208,map:a.tex.light,transparent:true,opacity:.89,depthWrite:false}),0,.045,0,size)
  shadow.rotation.x=-PI/2+(i===4?.28:0)
  const signal=a.glow(root,'#ff4617',0,(m.beast?1.13:1.56)*size,.1,2.7*size)
  const frost=a.glow(root,'#60cdff',0,size,0,3.5*size)
  return (t,speaking)=>{
    if(m.hp<=0&&m.fall<=0){root.visible=false;return}
    root.position.set(m.x,ground(i,m.x,m.z),m.z)
    body.rotation.y=PI-m.yaw
    const tilt=m.hp<=0?clamp(1-m.fall,0,1):0
    body.rotation.x=tilt*1.48-Math.max(0,m.hurt)*.62
    body.position.y=-tilt*tilt*1.4
    const step=Math.sin(m.cycle)*Math.min(.55,m.moving*.21)
    animate(t,Math.sin(PI*clamp(m.swing/.48,0,1)),step,speaking)
    signal.visible=m.wind>0||m.hurt>0;frost.visible=m.stun>0
  }
}
