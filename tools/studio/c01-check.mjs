// Offline verification only. Read the artifacts produced by c01-browser,
// without launching an authoring session or sending any command to a game.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const root=process.argv[2]??'dist'
const read=name=>readFileSync(join(root,name))
const json=name=>JSON.parse(read(name+'.json'))
const actions=(dir,name)=>{
  const {actions,errors}=json(dir+'/'+name)
  assert.deepEqual(errors,[])
  const done=new Set()
  for(const [i,a] of actions.entries()){
    assert.ok(a.from&&a.to&&a.type&&a.target&&Number.isFinite(a.seconds))
    if(i)assert.ok(actions[i-1].seconds<=a.seconds)
    if(a.type==='Evidência'){
      assert.equal(a.count,0)
      assert.ok(read(dir+'/'+a.target).length>0)
      assert.ok(!done.has(a.id),'Duplicated completion '+a.id)
      done.add(a.id)
    }else assert.equal(a.count,1)
  }
  for(const a of actions)if(a.id!=='Jornada')assert.ok(done.has(a.id),'Missing result '+a.id)
  return actions
}
// The C00 comparison is frozen. Count extra tasks and T05 separately,
// even if they happen to need fewer interactions than the main cohort.
const c00={
  N01:2,N02:2,N03:7,N04:3,N05:1,N06:1,N07:1,N08:1,
  P01:2,P03:1,P07:1,P08:3,C01:8,C02:1,C05:4,C06:2,C07:2,C08:2,
  E01:4,E02:4,E03:2,E06:1,M01:3,J01:4,J02:1,J04:7,F04:8,T01:2,T02:1,T04:2,
  F00:5,E04A:3,D02:7,D03:7,D04:7,D05:7,D06:7,D07:7,D08:4,F01A:3
}
const counted=new Map()
const sum=list=>list.reduce((a,b)=>a+b,0)
for(const pair of [['c01e','editor'],['c01a','environment'],['c01j','cast'],['c01n','neural'],
  ['c01n4','candidate'],['c01d2','author']]){
  for(const {id,count} of actions(...pair)){
    if(id!=='Jornada'&&count)counted.set(id,(counted.get(id)??0)+count)
  }
}
const comparable=Object.keys(c00)
for(const id of comparable){
  assert.ok(counted.has(id),'Missing '+id)
  assert.ok(counted.get(id)<=c00[id],'Cost regression '+id)
}
const total=sum(comparable.map(id=>counted.get(id)))
assert.ok(total<=107)
const extra=[...counted].filter(([id])=>!Object.hasOwn(c00,id)&&id!=='T05')
console.log({reference:sum(Object.values(c00)),comparable:comparable.length,total,extra:Object.fromEntries(extra),
  additional:sum(extra.map(([,n])=>n)),T05Attempt:counted.get('T05')})

for(const [a,b] of [['c01e/Exploratoria','c01e/Reaberta'],['c01a/Territorio','c01a/Territorio-2'],
  ['c01d2/Divina-C01','c01d2/Divina-Reaberta'],['c01x2/Escala','c01x2/Escala-2']])assert.deepEqual(json(a),json(b))
assert.deepEqual(json('c01n/Politica'),json('c01n4/Politica'))
const study=json('c01n/Estudo')
assert.ok(study.reviews[0].authorized&&study.rounds[0].receipt.result.run)
const score=json('c01d2/Divina-C01')
assert.deepEqual(score,JSON.parse(readFileSync('games/divina-comedia/projects/Divina-C01.json')))
const changed=structuredClone(score)
Object.assign(changed.regions[0].requirements[0],{kind:'mana',cost:25})
assert.deepEqual(changed,json('c01d2/Oferta'))
const qa=process.argv[3]??'c01qa',publication=process.argv[4]??'c01d2'
for(const [file,expected] of [['Divina-C01',score],['Oferta',changed]]){
  const path=publication+'/'+file
  assert.deepEqual(json(path),expected)
  const html=read(path+'.html').toString()
  assert.deepEqual(JSON.parse(html.match(/id="adventure-data" type="application\/json">([^<]+)/)[1]),expected)
  assert.doesNotMatch(html,/id="studio-runtime"|id="adv-code"|id="travessia-studio-start"/)
  const observations=json(qa+'/'+file+'-actions')
  assert.deepEqual(observations.map(t=>[t.mana,t.accepted]),[[24,file==='Divina-C01'],[25,true]])
}
console.log('OK · produto, reabertura, estudo e contraste de mana')
