import {angle,blocked,dist,indexObstacles,turn} from '@travessia/engine'
import {arena,altar,invocations,east,north,spawn,wrap,wrapZ,nearbyCopy,streamField,schools,addPlant,growTree,maturity} from './open-field.js'
import {structureSolids,boxObstacles} from './open-buildings.js'
import {Homestead} from './open-plan.js'
import {captureCampaignPlayer,restoreCampaignPlayer} from './campaign-player-state.js'
import {regions} from './mundo.js'
import {gifts} from './dons.js'

export const minerals=['âmbar','sal negro','vidro do vento','gelo eterno','ferro penitente','orvalho do Lete','prisma astral','luz do Empíreo']
export const harvestNames={wood:'lenha',herb:'erva'}
export const sealCost=4
export const teacherFor=id=>schools.find(s=>s.gifts.includes(id))
const position=({x,z})=>({x,z})
const nightPressure={cap:7,interval:7,wave:2}
const dayPressure={cap:3,interval:21,wave:1}
const quiet={cap:0,interval:5,wave:0}
const inHouse=(p,h)=>Math.abs(p.x-h.x)<1.87&&Math.abs(p.z-h.z)<1.87
export class OpenWorld {
  constructor(g,actor,equip){
    this.g=g
    this.actor=actor
    this.state=g.data.journey??={time:0,wood:0,herb:0,ore:Array(8).fill(0),seals:[],track:'witch'}
    this.level=g.level.exploration??={shelters:[],picked:{},homes:{}}
    this.state.saplings??=0
    this.level.plants??=[]
    this.level.serial??=0
    this.level.damage??={}
    this.homestead=new Homestead(this)
    // Preserve depleted objects in older saves, including legacy timers.
    for(const id of Object.keys(this.level.picked))this.level.picked[id]=true
    this.nextGrowth=0
    this.witches=[]
    this.falling=new Set()
    this.revision=0
    this.nextSave=g.time+30
    this.baseObstacles=g.obstacles.filter(o=>o!==g.crate&&!['boat','tree','cypress','rock','ice'].includes(o.kind))
    const saved=this.state.player
    Object.assign(g.p,spawn)
    if(saved?.chapter===g.i){
      const p=g.p
      Object.assign(p,{x:wrap(saved.x),z:wrapZ(saved.z),yaw:saved.yaw,pitch:saved.pitch??0})
      if(saved.hp>0)restoreCampaignPlayer(g,saved,equip)
    }
    Object.assign(g.guide,{x:g.p.x-1.65,z:g.p.z+1})
  }
  get completed(){return this.g.level.dead.includes(this.g.mission.bossId)}
  get invocation(){return !this.completed&&!this.level.awakened&&invocations[this.g.i]}
  get night(){return this.g.climate.state.day<.38}
  get sheltered(){return this.homestead.sheltered||this.sites.some(h=>h.design==='shelter'&&inHouse(this.g.p,h))}
  get pressure(){return this.sheltered?quiet:this.night?nightPressure:dayPressure}
  get sealed(){return this.state.seals.includes(this.g.i)}
  get track(){return this.state.track}
  get target(){
    const g=this.g,t=this.track
    if(t==='none')return null
    if(t==='return'&&g.i)return nearbyCopy(g.p,east)
    if(t==='shelter'&&this.level.camp)return nearbyCopy(g.p,this.level.camp)
    if(t==='witch'){
      const home=g.nearest(this.homes)
      if(home)return this.witches.find(w=>w.home.id===home.id)??home
    }
    if(t==='story'&&!g.mission.duel&&!g.mission.finished)return g.mission.target
    if(g.i===7&&this.completed)return null
    return g.boss??nearbyCopy(g.p,this.completed?north:this.invocation?altar:arena)
  }
  get goal(){
    const g=this.g
    if(this.track==='none')return 'Exploração · Tab para traçar uma rota'
    if(this.track==='return'&&g.i)return 'Voltar a '+regions[g.i-1].name
    if(this.track==='witch'&&this.homes.length)return 'Cabana de '+g.nearest(this.homes).school.name
    if(this.track==='shelter'&&this.level.camp)return 'Voltar ao abrigo'
    if(this.track==='story'&&!g.mission.duel&&!g.mission.finished)return g.mission.label
    if(g.i===7&&this.completed)return 'Seu nome voltou · Explore o Empíreo'
    if(!this.completed)return 'Norte · '+(this.invocation||g.region.boss)
    return this.sealed?'Ponte norte · '+regions[g.i+1].name:'Forje o selo de '+minerals[g.i]+' · R'
  }
  save(){
    const {p,i,mount}=this.g
    this.state.player=p.hp>0&&!mount?.rider?
      {chapter:i,...position(p),...captureCampaignPlayer(this.g)}:
      this.level.camp?{chapter:i,...this.level.camp,yaw:Math.PI}:null
  }
  refresh(force=false){
    const g=this.g
    if(!streamField(g,force))return
    const tiles=Array.from(g.field.tiles.values())
    this.homes=tiles.flatMap(t=>t.homes)
    this.nodes=tiles.flatMap(t=>t.nodes)
    this.growing=this.nodes.filter(o=>o.plant&&o.scale<1&&this.available(o))
    this.altar=nearbyCopy(g.p,altar)
    this.passes=[...(g.i<7?[north]:[]),...(g.i?[east]:[])].map(o=>nearbyCopy(g.p,o))
    this.sites=[
      {...nearbyCopy(g.p,arena),design:'shrine'},
      ...this.homes.map(h=>({...h,design:'hut'})),
      ...this.level.shelters.map(h=>({...nearbyCopy(g.p,h),design:'shelter'})),
      ...this.passes.map(h=>({...h,design:h.direction===1?'forward':'return'})),
    ].filter(h=>dist(g.p,h)<145)
    const solids=[]
    for(const h of this.sites){
      h.y=h.kind==='pass'?(h.direction===1?g.field.gateY:3):g.field.height(h.x,h.z)
      if(dist(g.p,h)<82)solids.push(...structureSolids(h))
    }
    this.parts=[]
    for(const piece of this.homestead.pieces){
      const near=nearbyCopy(g.p,piece),d=dist(near,g.p)
      if(d>145)continue
      const part=this.homestead.local(piece)
      this.parts.push(part)
      if(d<82)solids.push(...boxObstacles(part.colliders,0,0,0,part.level>0||['floor','stairs','roof'].includes(part.kind),part.y))
    }
    this.nodeRange=this.nodes.filter(o=>Math.abs(o.x-g.p.x)<85&&Math.abs(o.z-g.p.z)<85)
    this.blocks=solids.filter(o=>o.native)
    g.obstacles=[...this.baseObstacles,...tiles.flatMap(t=>t.props).filter(o=>this.available(o)),...solids.filter(o=>!o.high)]
    if(g.crate?.strength)g.obstacles.push(g.crate)
    if(g.mount&&!g.mount.rider)g.obstacles.push(g.mount.vehicle)
    indexObstacles(g.obstacles)
    this.revision++
  }
  // The player walks through ordinary edges. Only the span interaction can
  // change chapter. Keep nearby combat in the same local coordinate frame.
  move(){
    const g=this.g,p=g.p
    const dx=wrap(p.x)-p.x,dz=wrapZ(p.z)-p.z
    if(dx||dz){
      p.x+=dx;p.z+=dz
      for(const a of [g.guide,...g.mobs,...g.shots,...g.warnings,...this.witches,...g.links]){
        a.x+=dx;a.z+=dz
        if(a.baseX!=null){a.baseX+=dx;a.baseZ+=dz}
        a.brain?.translate(dx,dz)
        for(const o of [a.senses?.point,a.mark,a.abilityAnchor,a.origin,a.duel?.cast,
            ...(a.duel?.nodes??[]),...(a.duel?.rings??[])]){
          if(Number.isFinite(o?.x)&&Number.isFinite(o.z)){o.x+=dx;o.z+=dz}
        }
      }
      this.rebased=true
      g.pendingStrike?.sweep.rebase({x:dx,y:0,z:dz})
      g.send('audio-rebase',{x:dx,y:0,z:dz})
    }
    this.refresh()
  }
  tick(dt){
    const g=this.g
    this.state.time+=dt
    this.move()
    for(const o of this.falling)if(this.state.time>=o.fall.end){
      this.falling.delete(o)
      o.fall=null
      this.revision++
    }
    if(this.state.time>=this.nextGrowth)this.grow()
    if(g.time>=this.nextSave){
      this.nextSave=g.time+30
      g.save()
    }
    if(this.sheltered)g.p.hp=Math.min(g.p.max,g.p.hp+dt*3)
    this.residents()
  }
  available(node){return this.level.picked[node.id]===undefined}
  grow(){
    this.nextGrowth=this.state.time+10
    let changed=false
    for(const o of this.growing){
      if(growTree(o,this.state.time,this.g.field.spec.daySeconds))changed=true
      this.nextGrowth=Math.min(this.nextGrowth,o.plant.at+this.g.field.spec.daySeconds)
    }
    if(changed)this.refresh(true)
  }
  plantStatus(plant){
    const day=this.g.field.spec.daySeconds,age=maturity(plant,this.state.time,day)
    if(age===1)return 'Árvore adulta'
    return (age<.25?'Muda':'Árvore jovem')+' · '+Math.floor(age*100)+'% · '+Math.ceil((1-age)*day/60)+' min para crescer'
  }
  previewPlant(at){
    const {g,state}=this,p=g.p
    if(!state.saplings)return 'Derrube uma árvore para obter uma muda'
    const {x,z}=at
    const reach=dist(p,at)
    if(!Number.isFinite(reach)||reach<1||reach>3.4)return 'Plante entre 1 e 3,4 m do viajante'
    const y=g.field.height(x,z)
    if(!p.grounded||g.mount?.rider||g.field.bridge(x,z)||g.field.bank(x,z)<2||
        blocked(g.obstacles,p,at,.12)||blocked(g.obstacles,at,at,1.6)||
        this.sites.some(h=>dist(at,h)<6)||this.parts.some(o=>o.kind==='floor'&&dist(at,o)<2.6)||dist(nearbyCopy(at,arena),at)<22||
        [...g.items,g.star,...g.alive,...g.friends].some(o=>dist(at,o)<1.8)||
        Math.abs(y-g.field.height(p.x,p.z))>1||
        [[1,0],[-1,0],[0,1],[0,-1]].some(([u,v])=>Math.abs(y-g.field.height(x+u,z+v))>.55))
      return 'Procure solo seco, livre e sem muita inclinação'
    return null
  }
  plant(at){
    const {g,state,level}=this,p=g.p
    const site=at??{x:p.x+Math.sin(p.yaw)*1.9,z:p.z-Math.cos(p.yaw)*1.9}
    const reason=this.previewPlant(site)
    if(reason){g.send('toast',reason);return false}
    const {x,z}=site
    const plant={id:'planted:'+(++level.serial),x:wrap(x),z:wrapZ(z),at:state.time}
    for(const tile of g.field.tiles.values())addPlant(g,tile,plant,state.time)
    level.plants.push(plant)
    state.saplings--
    this.refresh(true)
    g.syncMotion()
    g.fx('bell',.45,1.2)
    g.send('toast','Muda plantada · Acompanhe o crescimento na mochila')
    g.save()
    return true
  }
  reachable(o){
    const g=this.g,p=g.p
    if(Math.abs(o.x-p.x)>=2.9||Math.abs(o.z-p.z)>=2.9||dist(p,o)>=2.9||!this.available(o)||!this.nodeRange.includes(o))return false
    if(Math.abs(g.field.height(p.x,p.z)+p.y-o.y)>2)return false
    if(Math.abs(turn(p.yaw,angle(p,o)))>1.05+(o.r||.15)/Math.max(.1,dist(p,o)))return false
    return !blocked(g.obstacles.filter(a=>a!==o),p,o)
  }
  strike(){
    const g=this.g,p=g.p
    const target=g.nearest(this.nodeRange.filter(o=>o.material!=='herb'&&!(o.scale<1)&&dist(p,o)<2.45&&
      Math.abs(turn(g.effectiveAim().yaw,angle(p,o)))<.4+o.r/Math.max(.1,dist(p,o))&&this.reachable(o)))
    if(target)this.harvest(target)
  }
  harvest(o,witch=null){
    if(witch?!this.available(o):!this.reachable(o))return false
    if(o.plant&&o.scale<1){this.g.send('toast',this.plantStatus(o.plant));return false}
    if(o.material!=='herb'){
      const blows=o.material==='wood'?3:2
      const damage=this.level.damage
      damage[o.id]=(damage[o.id]||0)+1
      this.g.fx('slash',.65,.75)
      this.g.sparks({...o,y:1},'fire',5)
      if(damage[o.id]<blows){this.g.send('toast',this.prompt(o));this.g.save();return true}
      delete damage[o.id]
    }
    if(o.material==='wood'){
      o.fall={end:this.state.time+1.25,yaw:angle(this.g.p,o)}
      this.falling.add(o)
    }
    this.level.picked[o.id]=true
    if(o.plant)this.level.plants=this.level.plants.filter(p=>p.id!==o.id)
    this.refresh(true)
    if(this.g.character)this.g.syncMotion()
    if(witch){witch.basket++;return true}
    const s=this.state,g=this.g
    if(o.material==='ore')s.ore[g.i]++
    else s[o.material]+=o.material==='wood'?2:1
    if(o.material==='wood')s.saplings++
    const amount=o.material==='ore'?s.ore[g.i]:s[o.material]
    g.send('toast',o.material==='wood'?'+2 lenhas · +1 muda · R para plantar':(harvestNames[o.material]??minerals[g.i])+' · '+amount+' na mochila')
    g.fx('bell',.45,1.4);g.sparks(o,'holy',8)
    g.save()
    return true
  }
  forge(){
    const g=this.g,s=this.state
    if(this.sealed||s.ore[g.i]<sealCost)return false
    s.ore[g.i]-=sealCost;s.seals.push(g.i)
    g.p.max+=6;g.p.hp=g.p.max
    g.send('toast','Selo de '+minerals[g.i]+' · Vida máxima +6')
    g.fx('bell');g.save()
    return true
  }
  heal(){
    const {g,state}=this
    if(!state.herb||g.p.hp>=g.p.max)return false
    state.herb--;g.p.hp=Math.min(g.p.max,g.p.hp+35)
    g.fx('bell');g.sparks(g.p,'holy',12);g.save();return true
  }
  rest(){
    if(!this.sheltered||!this.night)return false
    const g=this.g
    this.state.time+=((31-g.climate.state.hour)%24)*g.field.spec.daySeconds/24
    this.grow()
    g.climate.update(this.state.time)
    g.p.hp=g.p.max;g.save()
    return true
  }
  // Only a descriptor survives outside the activation radius. A resident
  // follows a daily routine and can interrupt her work to defend her home.
  residents(){
    const g=this.g
    if(this.witches.length)this.witches=this.witches.filter(w=>dist(g.p,w.home)<52)
    for(const h of this.homes){
      if(dist(g.p,h)>45)continue
      this.level.homes[h.id]??={...position(h),name:h.school.name}
      const current=this.witches.find(w=>w.home.id===h.id)
      if(current){current.home=h;continue}
      this.witches.push({...this.actor('friend',h.x,h.z+1),home:h,witch:true,face:3,basket:0,
        id:'witch-'+h.id,task:'Em casa',yaw:Math.PI})
    }
  }
  intent(w,dt){
    const g=this.g,home=w.home
    const enemy=g.nearest(g.alive.filter(m=>!m.boss&&dist(w,m)<13&&g.canSee(w,m)),w)
    if(enemy){
      w.task='Defendendo a cabana'
      w.yaw=angle(w,enemy)
      if(w.wait<=0){w.wait=2.1;w.swing=.5;g.shoot(w,enemy,'holy',24)}
      return
    }
    if(dist(g.p,w)<3){w.yaw+=turn(w.yaw,angle(w,g.p))*dt*6;return}
    const outside={x:home.x,z:home.z+3.3}
    const node=!this.night&&!w.balm&&w.basket<3&&g.nearest(this.nodeRange.filter(o=>
      o.material==='herb'&&this.available(o)&&o.z>=outside.z&&dist(home,o)<21&&
      !blocked(g.obstacles,outside,o,.32)),w)
    const goal=node||home
    w.task=node?'Colhendo ervas':this.night?'Em vigília':'Preparando um bálsamo'
    if(dist(w,goal)<1.25){
      if(node){this.harvest(node,w);w.swing=.6;g.sparks(w,'holy',5)}
      else if(w.basket){w.basket=0;w.balm=true}
      return
    }
    const door=node?inHouse(w,home):!inHouse(w,home)&&(Math.abs(w.x-home.x)>.37||w.z<home.z)
    const at=door?outside:goal
    w.yaw=angle(w,at);g.walk(w,at,1.45,dt)
  }
  offer(w,id){
    const g=this.g,rank=g.book.rank(id),index=g.order.indexOf(id)
    if(!this.witches.includes(w)||dist(g.p,w)>2.9||!w.home.school.gifts.includes(id))return {reason:'Outra escola'}
    if(rank>=gifts[id].ranks.length)return {reason:'Última forma'}
    if(rank&&g.book.sublevel(id)<3)return {reason:'Pratique até '+rank+'.3'}
    // Early lessons use amber so a starter never prevents a story rite.
    const material=rank?index:Math.max(0,index-2),cost=rank?rank+1:1
    return {material,cost,ready:this.state.ore[material]>=cost}
  }
  learn(w,id){
    const offer=this.offer(w,id)
    if(!offer.ready)return false
    const g=this.g,known=g.book.rank(id)
    const progress=known?g.book.teach(id):g.book.unlock(id)
    if(!progress)return false
    this.state.ore[offer.material]-=offer.cost
    if(known)g.acceptAbilityProgress(progress)
    else {g.save();g.send('toast',w.home.school.name+' ensinou '+gifts[id].name+' · '+gifts[id].key);g.fx('bell')}
    return true
  }
  get interactions(){
    const g=this.g
    return [...(this.invocation?[this.altar]:[]),...this.passes.filter(o=>this.onSpan(o)),...this.witches,...this.nodeRange.filter(o=>this.reachable(o))]
  }
  onSpan(o){
    const p=this.g.p
    return dist(p,o)<2.9&&Math.abs(o.direction===1?p.x-o.x:p.z-o.z)<1.96&&p.y<.65
  }
  prompt(o){
    if(o.kind==='altar'||o.direction===1&&this.invocation)return this.invocation+' · Altar das ruínas'
    if(o.witch)return 'Falar com '+o.home.school.name+' · '+o.task
    if(o.plant&&o.scale<1)return this.plantStatus(o.plant)
    if(o.material==='wood')return 'Cortar árvore · '+(this.level.damage[o.id]||0)+'/3'
    if(o.material==='ore')return 'Extrair '+minerals[this.g.i]+' · '+(this.level.damage[o.id]||0)+'/2'
    if(o.material==='herb')return 'Colher ervas do arbusto'
    if(o.direction===-1)return 'Voltar a '+regions[this.g.i-1].name
    if(!this.completed)return 'Vença '+this.g.region.boss
    if(!this.sealed)return 'Forje o selo de '+minerals[this.g.i]+' · R'
    return 'Atravessar para '+regions[this.g.i+1].name
  }
  use(o){
    const g=this.g
    if(o.kind==='altar'){
      if(!this.invocation||dist(g.p,o)>=2.9)return false
      this.level.awakened=true;g.waves.ensureBoss(g);g.fx('bell');g.save()
      return true
    }
    if(o.material)return this.harvest(o)
    if(o.witch){g.send('witch',o);return true}
    if(!this.passes.includes(o)||!this.onSpan(o)||g.mount?.rider)return false
    if(o.direction===1&&(!this.completed||!this.sealed)){g.send('toast',this.prompt(o));return false}
    const next=g.i+o.direction
    const arrival=o.direction===1?{x:east.x-10,z:east.z,yaw:-Math.PI/2}:{x:0,z:north.z+10,yaw:Math.PI}
    g.save()
    this.state.player={...this.state.player,...arrival,pitch:0,chapter:next}
    this.state.track='story'
    this.destination=next
    return true
  }
}
