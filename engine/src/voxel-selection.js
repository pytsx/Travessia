// The returned hit contains only serializable world information. The view
// supplies terrain meshes carrying the same BufferGeometry used by Rapier.
const surfaces=new WeakMap()
export function raycastVoxel(raycaster,objects){
  const hit=raycaster.intersectObjects(objects,false)[0]
  if(!hit)return null
  const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
  const cells=hit.object.geometry.userData.voxelFaces
  const j=hit.faceIndex*4
  const result=Object.freeze({point:Object.freeze(hit.point.toArray()),normal:Object.freeze(normal.toArray()),
    owner:cells?Object.freeze(Array.from(cells.subarray(j,j+3))):null,axis:cells?.[j+3]??0})
  surfaces.set(result,hit.object.geometry.attributes.position.array)
  return result
}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const offsets=[[1,0],[0,1],[-1,0],[0,-1]]
const freeze=Object.freeze
const leases=new WeakMap()
export function selectVoxel(pages,{hit,mode,actor,reach,brush='cell',turn=0,ticket,tool,
  resident=()=>true,permit=()=>0}){
  if(!vector(hit?.point)||!vector(hit.normal)||!vector(actor)||!(reach>0&&Number.isFinite(reach))||
    !['dig','fill'].includes(mode)||!['cell','line','ramp'].includes(brush)||
    !Number.isInteger(turn)||!offsets[turn])throw RangeError('Invalid voxel selection')
  const n=pages.cellsPerSide,size=pages.side/n,dig=mode==='dig',normal=hit.normal
  const direction=normal.map(Math.abs)
  const j=hit.axis?Math.abs(hit.axis)-1:direction.indexOf(Math.max(...direction))
  const sign=hit.axis?Math.sign(hit.axis):Math.sign(normal[j])
  function top(x,z){
    for(let y=n-1;y>0;y--)if(pages.read([x,y,z]))return y
    return 0
  }
  const anchor=hit.owner?.slice()??hit.point.map((v,i)=>Math.round(v/size-normal[i]*.2))
  if(!vector(anchor)||!anchor.every(Number.isSafeInteger)||!sign||j>2)throw RangeError('Invalid voxel face')
  if(!hit.owner)anchor[1]=top(anchor[0],anchor[2])
  if(!dig)anchor[j]+=sign
  const [dx,dz]=offsets[turn]
  const cells=[],tickets=dig?[]:pages.carried(),regions=[]
  const queue=[tickets.find(t=>t.ticket===ticket),...tickets.filter(t=>t.ticket!==ticket)]
  function add(center){
    const [x,y,z]=center,region=[Math.floor(x/n),Math.floor(z/n)]
    const position=center.map(v=>v*size),distance=Math.hypot(...position.map((v,i)=>v-actor[i]))
    const inside=y>0&&y<n, here=inside?pages.read(center):null
    const lot=dig?here:queue[cells.length]
    const cell={center:freeze(center),position:freeze(position),region:freeze(region),distance,
      material:lot?.material??null,home:lot?.home??null,massKg:lot?.massKg??0,
      volumeM3:size**3,ticket:dig?null:lot?.ticket??null}
    const page=resident(region)
    regions.push(page)
    let reason=!inside?'boundary':!page?'unloaded':distance>reach?'reach':
      dig&&!here?'empty':!dig&&here?'occupied':!lot?'cargo':null
    let workBudget=0
    if(!reason)try{
      workBudget=permit(cell,mode)
      if(!Number.isFinite(workBudget)||workBudget<0)reason='work'
    }catch(error){reason=error.message||'forbidden'}
    cells.push(freeze({...cell,allowed:!reason,reason,workBudget}))
  }
  if(brush==='cell')add(anchor)
  else for(let i=-1;i<=1;i++){
    const x=anchor[0]+i*dx,z=anchor[2]+i*dz,base=top(x,z)
    const count=brush==='line'?1:i+2
    for(let k=0;k<count;k++)add([x,base+(dig?-k:k+1),z])
  }
  const selection=freeze({revision:pages.revision,operation:mode,tool,ticket:dig?null:ticket,brush,turn,size,reach,
    anchor:freeze(anchor),axis:hit.axis??0,owner:hit.owner?freeze(hit.owner.slice()):null,
    normal:freeze(normal.slice()),point:freeze(hit.point.slice()),cells:freeze(cells),
    allowed:cells.every(c=>c.allowed),reason:cells.find(c=>c.reason)?.reason??null})
  // Hold only stable generation tokens, never a page or mesh in the public preview.
  leases.set(selection,{pages,resident,regions,surface:surfaces.get(hit)})
  return selection
}
export function voxelSurfaceMatches(selection,mesh){
  const surface=leases.get(selection)?.surface
  return !!surface && mesh?.vertices===surface
}

export function sameVoxelSelection(shown,current){
  const a=leases.get(shown),b=leases.get(current)
  if(!a||!b||a.pages!==b.pages||a.surface!==b.surface||shown.revision!==a.pages.revision||
    ['revision','operation','ticket','tool','brush','turn','allowed','reason'].some(k=>shown[k]!==current[k])||
    shown.cells.length!==current.cells.length)return false
  return current.cells.every((cell,i)=>{
    const prior=shown.cells[i]
    return a.regions[i]===b.regions[i]&&a.resident(prior.region)===a.regions[i]&&
      prior.center.every((n,j)=>n===cell.center[j])&&
      ['ticket','home','material','massKg','volumeM3','allowed'].every(k=>cell[k]===prior[k])
  })
}
export function prepareVoxelSelection(pages,shown,current){
  if(!shown?.allowed||!current?.allowed||!sameVoxelSelection(shown,current)||leases.get(shown).pages!==pages)
    throw RangeError(current?.reason??'stale')
  const mode=current.operation
  return pages.prepareBatch(current.cells.map(({center,workBudget,ticket},i)=>({
    revision:pages.revision+i,center,mode,workBudget,...(mode==='fill'?{ticket}:{})})))
}
