import * as T from '@travessia/engine/three'

const { clamp, smoothstep }=T.MathUtils
const color=n=>new T.Color(n)
const ember=color(0xff5c1d), warm=color(0xffb349), hot=color(0xffedc7)
const frost=color(0x57b4df), cold=color(0xcef7ff), mint=color(0x4bdeb0), mintCore=color(0xb9ffde)
const vector=()=>new T.Vector3()

// Divina Comédia's art direction. This bounded render-only emitter uses the
// existing instanced capsule batch, actual palm sockets + declared phase.
// No circles/glyphs, no new emitter clock, no hit or target queries.
export function spellHandEffects(){
  const a=vector(),b=vector(),p=vector(),q=vector(),direction=vector(),side=vector(),up=vector(),normal=vector()
  const rotation=new T.Quaternion()
  function idle(kind,hand,point){
    const c=kind==='fire'?warm:kind==='ice'?frost:mint
    point(hand,.012,c,.30)
  }
  function brasa({state,palms,anchor,t,point,segment,masteryScale=1}){
    const {phase,gain,charging,profile}=state
    const {prepared}=profile.markers
    // The accepted action already launched the real projectile. Its native
    // renderer bridges the actual dominant palm to simulated flight for
    // the first .15 s. Never keep a second orb behind at the casting hand.
    if(!charging)return
    const gathered=smoothstep(phase,0,prepared)
    // The old large rune ring competed with the hands and reticle. One
    // coherent orb, warm soft halo, dense hot core, sparks pulled inward.
    const strength=gain
    if(strength<=.005)return
    const radius=(.031+.020*gathered)*masteryScale
    point(anchor,radius*1.65,ember,.36*strength)
    point(anchor,radius,warm,.86*strength)
    point(anchor,radius*.43,hot,.95*strength)
    // Deterministic turbulent ember motes near the actual orb. Short
    // trajectories converge inward while charging; the real projectile owns release;
    // no fixed full orbit or persistent decorative geometry.
    for(let i=0;i<14;i++){
      const u=(t*.95+i*.61803398875)%1
      const travel=1-u
      const angle=i*2.399963+t*.7, vertical=Math.sin(i*5.37+t*1.6)
      direction.set(Math.cos(angle),vertical*.9,Math.sin(angle)).normalize()
      p.copy(anchor).addScaledVector(direction,radius*(.40+1.00*travel))
      q.copy(anchor).addScaledVector(direction,radius*(.40+1.00*travel+.14))
      segment(p,q,.0028,warm,.65*strength*(.55+.45*Math.sin(Math.PI*u)),.0010)
      if(i%3===0)point(p,.004,hot,.65*strength)
    }
    // Small supporting embers rise from actual palm to the forming orb.
    for(const key of ['l','r']){
      for(let i=0;i<3;i++){
        const f=(t*1.8+i*.31)%1
        p.copy(palms[key]).lerp(anchor,f)
        p.y+=Math.sin(f*Math.PI)*.015
        q.copy(palms[key]).lerp(anchor,Math.max(0,f-.12))
        segment(p,q,.003,ember,.48*strength*Math.sin(f*Math.PI),.001)
      }
    }
  }
  function geada({state,palms,sockets,anchor,t,point,segment}){
    const {phase,gain,charging,profile}=state
    const {prepared,released,recover}=profile.markers
    const burst=charging?0:smoothstep(phase,prepared,released)*(1-smoothstep(phase,released,recover))
    // Twin small crystallization blooms, not a second large glowing orb.
    // A narrow cold flash at the midpoint coincides with the shared push.
    if(burst>.005)point(anchor,.060,frost,.24*gain*burst)
    for(const key of ['l','r']){
      const at=palms[key], sign=key==='l'?1:-1
      sockets[key].getWorldQuaternion(rotation)
      normal.set(sign,0,0).applyQuaternion(rotation).normalize()
      up.set(0,1,0).applyQuaternion(rotation).projectOnPlane(normal).normalize()
      if(up.lengthSq()<.01)up.set(0,1,0).projectOnPlane(normal).normalize()
      side.crossVectors(normal,up).normalize()
      point(at,.025,frost,.48*gain)
      point(at,.009,cold,.72*gain)
      // Angular short crystals grow from each palm; release pushes crisp
      // shards outward along the actual hand normal, giving a two-sided burst.
      for(let i=0;i<6;i++){
        const az=i*2.40+.15*t, f=(t*1.2+i*.381)%1
        direction.copy(normal).multiplyScalar(.6)
          .addScaledVector(side,Math.cos(az)*.6).addScaledVector(up,Math.sin(az)*.6).normalize()
        const travel=.015+.085*burst*f
        p.copy(at).addScaledVector(direction,travel)
        q.copy(p).addScaledVector(direction,.019+.029*burst*(1-f))
        segment(p,q,.004,frost,gain*(.38+.43*burst)*(1-.55*f),.001)
        // Crisp asymmetrical branch tips, no connecting polygon.
        a.copy(p).lerp(q,.62);b.copy(a).addScaledVector(side,(i%2?1:-1)*.010).addScaledVector(up,.008)
        segment(a,b,.0024,cold,.62*gain*(1-.65*f),.0008)
        if(burst>.10&&i%2===0)point(q,.007,cold,gain*burst*.52)
      }
    }
  }
  function laco({state,palms,primary='l',t,point,segment}){
    const {phase,gain,charging,profile}=state
    const {released,recover}=profile.markers
    const strength=gain*(charging?.7:1-smoothstep(phase,released,recover)*.55)
    // Preparation has no remote endpoint: a tiny tension spark only on the
    // reaching hand, plus short local filaments toward the opposing grip.
    // Actual player-to-target tether is emitted ONLY from the real link event.
    const source=palms[primary],support=palms[primary==='r'?'l':'r']
    point(source,.017,mint,strength*.78)
    point(source,.006,mintCore,strength*.90)
    for(let i=0;i<3;i++){
      const f=(t*1.7+i*.33)%1
      p.copy(source).lerp(support,.06+f*.20)
      q.copy(source).lerp(support,.025+f*.20)
      segment(p,q,.0025,mint,strength*(1-f)*.52,.001)
    }
  }
  const artists={fire:brasa,ice:geada,pull:laco}
  return {
    draw(kind,params){
      const render=artists[kind]
      if(!render)return false
      if(!params.state||params.state.gain<.005){idle(kind,params.palms[params.primary??'l'],params.point);return true}
      render(params);return true
    },
    tether({start,end,time,until,t,point,segment}){
      // Link lifetime is the actual game event lifetime; no fabricated
      // target, prediction, or aim ray. Narrow tension with one bright core.
      const k=clamp((until-time)/.36,0,1)
      if(k<=0)return
      a.copy(start)
      for(let i=1;i<=10;i++){
        const f=i/10
        b.copy(start).lerp(end,f)
        // A restrained tension ripple (at most 2 cm), zero at endpoints.
        b.y+=Math.sin(Math.PI*f)*.020*Math.sin(t*10+f*12)
        segment(a,b,.018,mint,k*.64,.012)
        segment(a,b,.004,mintCore,k*.90,.0025)
        a.copy(b)
      }
      point(end,.048,mint,k*.63)
      point(end,.012,mintCore,k)
    },
  }
}

// This is the already accepted visual game event's target, not nearest/
// current aim. Follow the exact identified actor if still live; otherwise
// preserve the real event hit point until its original expiration.
export function pullLinkEndpoint(link,mobs,eye,out){
  if(!link||link.kind!=='pull'||link.origin||
    ![link.x,link.y,link.z,link.until].every(Number.isFinite))return false
  const target=link.targetId==null?null:mobs.find(m=>m.id===link.targetId&&m.hp>0)
  if(target){
    const y=eye(target)-.22
    if([target.x,y,target.z].every(Number.isFinite)){out.set(target.x,y,target.z);return true}
  }
  out.set(link.x,link.y,link.z)
  return true
}
