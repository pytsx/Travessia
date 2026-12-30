// The returned hit contains only serializable world information. The view
// supplies terrain meshes carrying the same BufferGeometry used by Rapier.
export function raycastVoxel(raycaster,objects){
  const hit=raycaster.intersectObjects(objects,false)[0]
  if(!hit)return null
  const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
  const cells=hit.object.geometry.userData.voxelFaces
  const j=hit.faceIndex*4
  return {point:hit.point.toArray(),normal:normal.toArray(),
    owner:cells?Array.from(cells.subarray(j,j+3)):null,axis:cells?.[j+3]??0}
}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const offsets=[[1,0],[0,1],[-1,0],[0,-1]]
const freeze=Object.freeze
export function selectVoxel(pages,{hit,mode,actor,reach,brush='cell',turn=0,ticket,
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
  const cells=[],tickets=dig?[]:pages.carried()
  const queue=[tickets.find(t=>t.ticket===ticket),...tickets.filter(t=>t.ticket!==ticket)]
  function add(center){
    const [x,y,z]=center,region=[Math.floor(x/n),Math.floor(z/n)]
    const position=center.map(v=>v*size),distance=Math.hypot(...position.map((v,i)=>v-actor[i]))
    const inside=y>0&&y<n, here=inside?pages.read(center):null
    const lot=dig?here:queue[cells.length]
    const cell={center:freeze(center),position:freeze(position),region:freeze(region),distance,
      material:lot?.material??null,home:lot?.home??null,massKg:lot?.massKg??0,
      volumeM3:size**3,ticket:dig?null:lot?.ticket??null}
    let reason=!inside?'boundary':!resident(region)?'unloaded':distance>reach?'reach':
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
  return freeze({revision:pages.revision,operation:mode,brush,turn,size,reach,
    normal:freeze(normal.slice()),point:freeze(hit.point.slice()),cells:freeze(cells),
    allowed:cells.every(c=>c.allowed),reason:cells.find(c=>c.reason)?.reason??null})
}

// Re-run the same admission on the current actor & physics state before
// spending anything. A stale aim may never target a neighboring cell.
export function prepareVoxelSelection(pages,shown,current){
  if(!shown?.allowed||!current?.allowed||shown.revision!==pages.revision||
    shown.revision!==current.revision||shown.operation!==current.operation||
    shown.cells.length!==current.cells.length||current.cells.some((c,i)=>{
      const prior=shown.cells[i]
      return prior.center.join()!==c.center.join()||prior.ticket!==c.ticket||prior.home!==c.home
    }))throw RangeError(current?.reason??'stale')
  const mode=current.operation
  return pages.prepareBatch(current.cells.map(({center,workBudget,ticket},i)=>({
    revision:pages.revision+i,center,mode,workBudget,...(mode==='fill'?{ticket}:{})})))
}
