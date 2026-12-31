// Production, file://, fresh profile, network blocked, no trainer.
// Optional film reads the actual two WebGL views immediately after seeking.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=process.env.OUT??'dist/research/offline'
const root=process.env.RELEASE??'dist/research/release'
mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const p=await b.newPage({offline:true,viewport:{width:1720,height:960}})
const errors=[],requests=[],cases=[]
p.on('pageerror',err=>errors.push(err.message))
p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
p.setDefaultTimeout(150000)
const ui=k=>p.locator('[data-m="'+k+'"]')
const ready=()=>p.waitForFunction(()=>!document.querySelector('[data-m=compare]').disabled&&
  document.querySelector('[data-m=info]').textContent.includes('passos a'))
let frame=0
async function film(name,steps=900){
  const metrics=await ui('metrics').innerText()
  cases.push({name,metrics,info:await ui('info').innerText()})
  console.log(name,metrics.split('\n').slice(6,12))
  if(!process.env.FILM)return
  for(let t=0;t<steps;t+=5){
    const data=await p.evaluate(({t,name})=>{
      const m=k=>document.querySelector('[data-m="'+k+'"]')
      const el=m('tick')
      el.value=t
      el.dispatchEvent(new Event('input'))
      const source=document.querySelector('#body-screen canvas')
      const c=document.createElement('canvas')
      c.width=1280;c.height=720
      const g=c.getContext('2d')
      g.fillStyle='#14202b';g.fillRect(0,0,c.width,c.height)
      g.drawImage(source,0,63,1280,590)
      g.fillStyle='#10202b';g.fillRect(639,0,2,720)
      const text=(x,y,label,color,size)=>{
        g.fillStyle=color;g.font='500 '+size+'px sans-serif';g.fillText(label,x,y)
      }
      text(30,40,'A    /    Referência física','#ebc78d',23)
      text(670,40,'B    /    Experimental R4   ·   v8','#87e0c6',23)
      text(1180,40,(t/60).toFixed(2).replace('.',',')+' s','#b4c3cf',20)
      text(30,690,name,'#e4ebf6',21)
      text(670,690,'Travessia Studio    /    60 passos por segundo    ·    12 imagens/s','#b4c3cf',17)
      for(const k of ['A','B']){
        const x=k==='A'?30:670
        g.fillStyle='rgba(14,25,35,.85)';g.fillRect(x,81,375,38)
        text(x+14,106,m('live'+k).textContent,'#ecf6ff',18)
      }
      g.fillStyle='#77cebc';g.fillRect(0,650,t*1280/899,3)
      return c.toDataURL('image/jpeg',.94).split(',')[1]
    },{t,name})
    writeFileSync(out+'/'+String(frame++).padStart(5,'0')+'.jpg',Buffer.from(data,'base64'))
  }
}
try{
  await p.goto(pathToFileURL(root+'/Divina-Comedia.html').href)
  await p.getByRole('button',{name:'Opções',exact:true}).click()
  const pref=p.locator('label').filter({hasText:'Corpo físico dos Dízimos'}).locator('input')
  assert.equal(await pref.isChecked(),false)
  await pref.check()
  for(const [file,expected] of [['Politicas/Corpo-R4-v8.json','Neural v8'],['Politicas/Corpo-R4-v9-voto-de-teste.json','Neural v9'],['Estudo-R4.json','Arquivo inválido']]){
    await p.setInputFiles('#motor-policy',root+'/'+file)
    await p.waitForFunction(text=>document.querySelector('#motor-policy').parentElement.textContent.includes(text),expected)
    if(expected==='Neural v8'){
      await p.getByRole('button',{name:'Usar referência física',exact:true}).click()
      assert.match(await p.locator('#motor-policy').locator('..').innerText(),/experimental/)
    }
  }
  await p.goto(pathToFileURL(root+'/Travessia-Studio.html').href)
  await p.waitForSelector('#ws:not([inert])')
  await p.locator('#ws-project-files button',{hasText:'Aprendizado motor'}).click()
  await ready()
  assert.ok(await ui('train').isDisabled())
  await ui('load').click()
  await ui('file').setInputFiles(root+'/Estudo-R4.json')
  await p.waitForFunction(()=>document.querySelector('[data-m=status]').textContent.includes('18 rodadas'))
  await ready()
  assert.equal(await ui('history').locator('button').count(),18)
  assert.equal(await ui('reviewLog').locator('button').count(),0)
  await p.screenshot({path:out+'/offline.png'})
  await film('01    /    Impacto em marcha    ·    142000')
  for(const [i,name] of [[4,'02    /    Rampa    ·    143372'],[5,'03    /    Mudança de direção    ·    143715']]){
    await ui('scenario').selectOption('saved-'+i)
    await ui('compare').click();await ready()
    await film(name)
  }
  await ui('undo').click();await ready()
  assert.match(await ui('b').locator('option:checked').textContent(),/^v7 /)
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(out+'/acceptance.json',JSON.stringify({cases,errors,requests,rollback:true,frames:frame},null,2))
}finally{await b.close()}
