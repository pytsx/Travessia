// Continue a project saved by the crossing journey. None of the demonstration
// cast, scenes, lines or story logic is compiled into the editor or the player.
import assert from 'node:assert/strict'
const chapters=[
 ['O vendaval','storm','Busque abrigo entre os arcos','Pena','Francesca','O vento leva os nomes de quem passa. Guarde esta pena junto ao ramo.'],
 ['Cócito','stone','Rompa a guarda da galeria','Cristal','Guardião do gelo'],
 ['As sete marcas','court','Cruze o pátio das sete colunas','Selo'],
 ['Jardim do Éden','garden','Encontre a trilha de volta','Folha','Beatriz','Leve a folha ao terraço. De lá, procure a primeira estrela.'],
 ['As esferas','dusk','Liberte a estrela','Estrela','Vigia do crepúsculo'],
 ['Empíreo','dawn','Caminhe até a última luz','Aurora','Beatriz','Já não precisamos de uma tocha. Siga entre os arcos até o sol nascer.']
]

export async function appendChapters({p,mark,click,type,choose,check,save,shot}){
 await click('#lab-chapters button:last-child')
 const count=await p.locator('#lab-chapters button').count()
 assert.ok(count>=2&&count<=8)
 for(const [i,[title,scene,goal,reward,name,line]] of chapters.entries()){
   if(i+2<count)continue
   mark('Capítulo '+(i+3)+' · '+title)
   await type('#story-next',title)
   await choose('#story-location',scene)
   await click('#story-append')
   await p.waitForFunction(t=>document.querySelector('#story-chapter').value===t||document.querySelector('#story-error').value,title)
   await check()
   if(name){
     await click('#ws-content')
     await click(line?'[data-insert=guide]':'[data-insert=enemy]')
     await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
     const b=await p.locator('#lab-canvas').boundingBox()
     await click('#lab-canvas',{x:Math.round(b.width*.55),y:Math.round(b.height*.68)})
     await p.waitForSelector('#cast-person')
     await type('#lab-x',line?2:0);await type('#lab-z',line?5:4)
     await type('#cast-name',name)
     if(line)await type('#cast-line',line)
     await click('#cast-actor');await check()
     await click('#ws-unselect')
     if(!line){await click('#cast-apply');await check()}
     await click('#ws-story')
     await choose('#story-when',line?'talk':'defeat')
   }
   await type('#story-quest',goal);await type('#story-reward',reward)
   await click('#story-save');await check()
   await save('#lab-save','capitulo-'+(i+3)+'.json')
 }
 await choose('#story-finish','local')
 await click('#story-light');await click('#story-style');await check()
 await type('#story-title','O ramo e a estrela')
 await type('#story-subtitle','Oito passagens da floresta ao amanhecer')
 await click('#story-menu');await check()
 await click('#story-check');await check()
 const report=await p.innerText('#story-report')
 assert.match(report,/8 capítulos/);assert.match(report,/1 ponte/)
 await shot('oito-capitulos')
 await click('#lab-chapters button:first-child')
}

export async function finishChapters({p,mark,action,waitHud,shot}){
 const move=async()=>{
   const id=await p.getAttribute('#journey-hud','data-chapter')
   action('key','Shift + W')
   await p.keyboard.down('Shift');await p.keyboard.down('w')
   try{
     await p.waitForFunction(id=>{
       const s=document.querySelector('#journey-hud').dataset
       return s.chapter!==id||s.complete==='true'||!!document.querySelector('#lab-status[data-error]')
     },id,{timeout:240000})
     assert.equal(await p.locator('#lab-status[data-error]').count(),0)
   }finally{await p.keyboard.up('w');await p.keyboard.up('Shift')}
 }
 await move()
 for(const [i,[title,scene,,reward,name,line]] of chapters.entries()){
   mark('Jogar · '+title)
   await waitHud(title)
   await p.focus('#lab-canvas')
   if(line){
     await waitHud('1  Aceitar')
     action('key','1');await p.keyboard.press('1');await waitHud('saída')
   }else if(name){
     // The second guard stands downhill. Aim at the torso by dragging the
     // same reticle as in the editor. Never alter the camera or shot state.
     if(scene==='dusk'){
       await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.tick)>14)
       await shot('mira-antes')
       const box=await p.locator('#lab-canvas').boundingBox()
       const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2)
       action('drag','Shift + arraste',{from:[x,y],to:[x,y+92]})
       await p.mouse.move(x,y);await p.keyboard.down('Shift')
       try{
         await p.mouse.down()
         try{await p.mouse.move(x,y+92,{steps:4})}finally{await p.mouse.up()}
       }finally{await p.keyboard.up('Shift')}
       assert.equal(await p.evaluate(()=>document.pointerLockElement===null),true)
       const tick=Number(await p.getAttribute('#lab-player-motion','data-tick'))
       await p.waitForFunction(t=>Number(document.querySelector('#lab-player-motion').dataset.tick)>t+6,tick)
       await shot('mira-depois')
     }
     for(const hp of [54,18,0]){
       await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('recarga 0'))
       action('key','Q');await p.keyboard.down('q')
       try{await waitHud(name+' · '+hp+' PV')}finally{await p.keyboard.up('q')}
     }
   }
   await shot('cena-'+(i+3))
   await move()
   await waitHud(reward)
 }
 await waitHud('Aurora')
}
