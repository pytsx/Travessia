// Native browser integration fixture, NOT a new application runtime.
// The same neutral Studio history/world/physics ports bind the UI adapter.
import * as T from '@travessia/engine/three'
import { prepareCharacters, characterController } from '@travessia/engine/character-controller'
import { blank, makeWorld, simulate, studioSpec, validate } from '../../studio/world.js'
import { history } from '../../studio/history.js'
import { validateNavigationProbe } from '../../studio/navigation.js'
import { mountNavigationPanel } from '../../studio/navigation-panel-ui.js'
import { navigationOverlay } from '../../studio/navigation-overlay.js'

await prepareCharacters()
const $=id=>document.getElementById(id)
const scene=new T.Scene(),overlay=navigationOverlay(scene)
const block=(id,z)=>({id,kind:'block',x:0,z,y:0,scale:3,yaw:0,solid:true})
const initial={...blank(),entities:[-4.5,-1.5,1.5,4.5].map((z,i)=>block(i+1,z))}
function codec(doc){validate(doc);if(doc.navigation!==undefined)validateNavigationProbe(doc.navigation);return doc}
let edits=history(initial,{load:codec,validate:codec}),world,sim,controller,time=0,panel
function rebuild(){
  panel?.invalidate()
  controller?.dispose();sim?.dispose()
  const doc=edits.document;world=makeWorld(doc);sim=simulate(doc,world)
  controller=characterController(studioSpec,world.field,{splitSupport:false})
  controller.sync(sim.colliders())
  time=0
  panel?.sync()
}
rebuild()
panel=mountNavigationPanel($('tools'),{
 document:()=>edits.document,
 edit(fn){edits.edit(fn);rebuild()},
 ports:()=>({field:world.field,entities:edits.document.entities,colliders:sim.colliders(),clearSegment:controller.clearSegment}),
 observe(){const c=edits.document.navigation;return {time,self:c.start,target:c.end}},
 show(route){overlay.show(route);$('count').value=scene.getObjectByName('StudioNavigationDiagnostic').children.length},
 clear(){overlay.clear();$('count').value='0'}
})
$('undo').onclick=()=>{edits.undo();rebuild()}
$('redo').onclick=()=>{edits.redo();rebuild()}
$('save').onclick=()=>{$('json').value=JSON.stringify(edits.document)}
$('reopen').onclick=()=>{edits=history(JSON.parse($('json').value),{load:codec,validate:codec});rebuild()}
$('remove-wall').onclick=()=>{edits.edit(d=>{d.entities=[]});rebuild()}
window.addEventListener('pagehide',()=>{panel.dispose();overlay.dispose();controller.dispose();sim.dispose()},{once:true})
$('ready').textContent='Native navigation fixture ready'
