import {formatVesselVolume} from './conserved-basin-vessel.js'
import {hudIcon} from './hud-icons.js'
// Existing controls own actual clicks, pointer feedback and world.atomic.
// This preview only adds a finite measured vessel's two explicit intentions.
export function mountVesselUI({pilot,world,selectHand,action,denied,turn}){
 const root=document.createElement('div');root.id='water-vessel-panel';root.className='hotbar'
 Object.assign(root.style,{alignItems:'center',gap:'6px',padding:'5px 9px',pointerEvents:'auto'})
 const label=document.createElement('span');label.id='water-vessel-volume';label.setAttribute('role','status');label.setAttribute('aria-live','polite');root.append(label)
 const balanceLabel=pilot.cultivation?document.createElement('small'):null
 if(balanceLabel){balanceLabel.id='water-vessel-balance';balanceLabel.style.fontSize='11px';balanceLabel.style.whiteSpace='normal';root.append(balanceLabel)}
 let mode=null,shown=null,lastBalance=-1
 const buttons=new Map()
 for(const [kind,text] of [['collect','Captar água'],['deposit','Depositar água']]){
  const b=document.createElement('button');b.id='water-vessel-'+kind;b.type='button';b.innerHTML=hudIcon('flask')+'<span>'+text+'</span>';b.setAttribute('aria-label',text)
  Object.assign(b.style,{display:'flex',alignItems:'center',gap:'5px',padding:'5px 8px'})
  b.onclick=()=>{selectHand();mode=kind;shown=null;refresh()}
  buttons.set(kind,b);root.append(b)
 }
 document.querySelector('footer').prepend(root)
 function refresh(){
  label.textContent='Recipiente '+formatVesselVolume(pilot.cargoM3)+' / 1 L'
  if(balanceLabel){
   const s=pilot.balance()
   if(s)balanceLabel.textContent='Superfície '+formatVesselVolume(s.freeM3)+' · Solo '+formatVesselVolume(s.retainedM3)+' · Saídas '+formatVesselVolume(s.evaporatedM3+s.drainedM3+s.uptakeM3)+(pilot.network?' · Bacias '+s.basinCount+' ('+s.activeCount+' ativas)':'')
   lastBalance=Math.floor(world.data.tick/60)
  }
  for(const [kind,b] of buttons){b.classList.toggle('active',mode===kind);b.setAttribute('aria-pressed',String(mode===kind))}
 }
 function cancel(){mode=null;shown=null;refresh()}
 function present(point){
  if(balanceLabel&&lastBalance!==Math.floor(world.data.tick/60))refresh()
  if(mode&&point)shown={x:point.x,y:point.y,z:point.z,revision:world.pages.revision,changed:world.changed}
  else shown=null
 }
 function use(point){
  if(!mode||!shown||!point||shown.revision!==world.pages.revision||shown.changed!==world.changed||
    Math.hypot(shown.x-point.x,shown.z-point.z)>.06||Math.abs(shown.y-point.y)>.03)
    return denied('Confirme novamente o ponto apresentado.')
  const intent=mode;turn(point)
  return action(()=>{
   const receipt=pilot.transfer(intent,point.x,point.z)
   const kind=receipt.kind==='source'?'captado do rio':receipt.kind==='collect'?'captado da bacia':receipt.kind==='irrigate'?'retido no solo':'depositado na bacia'
   return formatVesselVolume(receipt.amountM3)+' · '+kind
  })
 }
 function irrigateBed(b){
  if(!pilot.cultivation||mode!=='deposit')return denied('A água retida no solo não pode ser captada pelo recipiente.')
  turn(b)
  return action(()=>{const r=pilot.transfer('deposit',b.x,b.z,b);return formatVesselVolume(r.amountM3)+' · retido no solo'})
 }
 refresh()
 return {refresh,cancel,present,use,irrigateBed,...(typeof __TEST__!=='undefined'&&__TEST__?{presented:()=>shown&&{...shown}}:{}),get handlesBed(){return pilot.cultivation&&!!mode},get active(){return !!mode},get context(){return mode==='collect'?'Captação: clique na água do rio ou da bacia':mode==='deposit'?(pilot.cultivation?'Depósito: clique no canteiro ou no fundo da bacia':'Depósito: clique no fundo da bacia escavada'):null}}
}
