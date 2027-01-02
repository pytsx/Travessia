import {createFloorPlan,floorSession,editFloorPlan,compileFloorPlan} from '@travessia/engine/floor-plan'
import {nearbyCopy,wrap,wrapZ,arena} from './open-field.js'

const requireSite=(ok,reason)=>{if(!ok)throw RangeError(reason)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const cell=(x,z,l)=>l+'/'+x+'/'+z
const adjacent=[[0,-1,0,0,0],[1,0,1,0,1],[0,1,0,1,0],[-1,0,0,0,1]]

// Flood through open edges. All cells of a room need cover, a continuous
// perimeter and an entrance. Shared internal walls can create separate rooms.
function coveredRooms(doc){
  const tiles=new Map(),edges=new Map(),cover=new Set(),inside=new Map()
  for(const p of doc.parts){
    const key=cell(p.x,p.z,p.level)
    if(p.kind==='floor'){
      tiles.set(key,p)
      if(p.level)cover.add(cell(p.x,p.z,p.level-1))
    }else if(p.kind==='roof')cover.add(key)
    else if(p.kind!=='stairs')edges.set(key+'/'+p.turn,p.kind)
  }
  const seen=new Set()
  for(const [key,tile] of tiles){
    if(seen.has(key))continue
    const queue=[tile]
    let closed=true,door=false
    seen.add(key)
    for(const {x,z,level:l} of queue){
      if(!cover.has(cell(x,z,l)))closed=false
      for(const [dx,dz,i,j,q] of adjacent){
        const edge=edges.get(cell(x+i,z+j,l)+'/'+q)
        if(edge){if(edge==='door')door=true;continue}
        const next=cell(x+dx,z+dz,l)
        if(!tiles.has(next))closed=false
        else if(!seen.has(next)){seen.add(next);queue.push(tiles.get(next))}
      }
    }
    if(closed&&door)for(const p of queue)inside.set(cell(p.x,p.z,p.level),p)
  }
  return inside
}

export class Homestead {
  constructor(world){
    this.world=world
    this.session=floorSession(world.level.plan??createFloorPlan({grid:2.5,storey:2.6,seed:world.g.seed>>>0}))
    this.compile()
  }
  compile(){
    const doc=this.session.doc
    this.pieces=compileFloorPlan(doc)
    this.inside=coveredRooms(doc)
    this.camps=[]
    for(const p of this.inside.values())if(!p.level)this.camps.push({x:wrap((p.x+.5)*doc.grid),z:wrapZ((p.z+.5)*doc.grid)})
  }
  get sheltered(){
    const {p,field}=this.world.g,{grid,storey}=this.session.doc
    if(!this.inside.size)return false
    const y=field.height(p.x,p.z)+p.y+(p.support||0)
    for(const tile of this.inside.values()){
      const at=nearbyCopy(p,{x:(tile.x+.5)*grid,z:(tile.z+.5)*grid})
      if(Math.abs(p.x-at.x)<grid/2&&Math.abs(p.z-at.z)<grid/2&&y>=tile.deck-.32&&y<tile.deck+storey-.1)return true
    }
    return false
  }
  local(piece){
    const at=nearbyCopy(this.world.g.p,piece)
    return {...piece,...at,colliders:piece.colliders.map(c=>({...c,x:c.x+(at.x-piece.x),z:c.z+(at.z-piece.z)}))}
  }
  // Use the existing grid island's coordinate frame even on the opposite
  // bank of a world seam. The floor-plan compiler works in Euclidean metres.
  position(at){
    const near=this.pieces.find(p=>p.kind==='floor'&&distance(nearbyCopy(at,p),at)<24)
    return near?nearbyCopy(near,at):{x:wrap(at.x),z:wrapZ(at.z)}
  }
  check(piece,remove){
    const w=this.world,{g}=w,p=g.p,part=this.local(piece)
    requireSite(distance(part,p)<16,'Construa a até 16 m do viajante')
    if(remove)return
    if(!piece.level&&piece.kind==='floor'){
      const half=this.session.doc.grid/2
      for(const x of [part.x-half,part.x,part.x+half])for(const z of [part.z-half,part.z,part.z+half])
        requireSite(g.field.bank(x,z)>1.5&&!g.field.bridge(x,z),'Procure terra firme')
      requireSite(!w.sites.some(s=>distance(s,part)<6)&&distance(nearbyCopy(p,arena),part)>22,'Preserve a passagem e as construções locais')
    }
    for(const c of part.colliders){
      const touches=(o,r)=>Math.hypot(Math.max(0,Math.abs(o.x-c.x)-c.halfX),Math.max(0,Math.abs(o.z-c.z)-c.halfZ))<r
      for(const a of [p,...g.alive,...g.friends]){
        if(!touches(a,(a.r||.34)+.06))continue
        const feet=g.field.height(a.x,a.z)+(a.support||0)+(a.y||0)
        requireSite(feet>=c.top-.01||feet+1.88<=c.bottom,'Há alguém neste espaço')
      }
      requireSite(!g.obstacles.some(o=>o.kind!=='building'&&touches(o,o.mature?.r||o.r||.3))&&
        ![...g.items,g.star].some(o=>touches(o,.45)),'Retire o obstáculo antes de construir')
    }
  }
  preview(command){
    const w=this.world,{g}=w
    try{
      const from=command.from&&this.position(command.from)
      const draft=editFloorPlan(this.session,{...command,from,to:command.to&&nearbyCopy(from,command.to)},{
        height:(x,z)=>{const at=nearbyCopy(g.p,{x,z});return g.field.height(at.x,at.z)},
      })
      const cost=draft.added.length-draft.removed.length
      let reason
      try{
        for(const p of draft.added)this.check(p,false)
        for(const p of draft.removed)this.check(p,true)
        for(const p of draft.updated)this.check(p,false)
        requireSite(cost<=w.state.wood,'Faltam '+(cost-w.state.wood)+' de lenha')
      }catch(e){if(!(e instanceof RangeError))throw e;reason=e.message}
      return {...draft,command,cost,reason,base:this.session}
    }catch(e){
      if(!(e instanceof RangeError))throw e
      return {command,reason:e.message,added:[],removed:[]}
    }
  }
  commit(proposal){
    if(!proposal||proposal.reason||proposal.base!==this.session)return false
    const w=this.world,{g}=w
    const next=this.preview(proposal.command)
    if(next.reason)return false
    this.session=next.session
    this.compile()
    w.level.plan=this.session.doc
    w.state.wood-=next.cost
    w.level.camp=this.camps.at(-1)??w.level.shelters.at(-1)??null
    if(!w.level.camp&&w.track==='shelter')w.state.track='none'
    for(const part of next.added)if(part.kind==='floor'&&!part.level){
      const at=nearbyCopy(g.p,part)
      for(const o of w.nodeRange)if(o.material==='herb'&&Math.max(Math.abs(o.x-at.x),Math.abs(o.z-at.z))<this.session.doc.grid/2+.12)w.level.picked[o.id]=true
    }
    w.refresh(true)
    g.syncMotion()
    g.save()
    return true
  }
}
