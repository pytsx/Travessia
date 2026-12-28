import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneCollection} from '@travessia/engine/scene-transition'
const scene=id=>({id,document:'document-'+id,anchors:['entry','exit','branch']})
const link=(id,a,b,anchor='exit')=>({id,from:{scene:a,anchor},to:{scene:b,anchor:'entry'},mode:'continuous'})
const sequence={version:1,topology:'sequence',entry:'a',scenes:['a','b','c'].map(scene),transitions:[link('ab','a','b'),link('bc','b','c')]}
test('versioned ordered scene references roundtrip, frozen independent identity, no execution or implicit successor',()=>{
 const raw=structuredClone(sequence),c=sceneCollection(raw);assert.deepEqual(c.definition,sequence);assert.deepEqual(c.order,['a','b','c'])
 assert.equal(c.scene('b').document,'document-b');assert.equal(c.successor('a'),c.transition('ab'));assert.equal(c.successor('c'),null);assert.deepEqual(c.outgoing('missing'),[])
 raw.scenes[0].anchors[0]='modified';raw.transitions[0].to.scene='c';assert.deepEqual(c.definition,sequence)
 assert.ok(Object.isFrozen(c.definition.transitions[0].to));assert.ok(Object.isFrozen(c.outgoing('a')))
 assert.deepEqual(sceneCollection(JSON.parse(JSON.stringify(c.definition))).order,c.order)
 assert.equal(sceneCollection({...sequence,scenes:[scene('a')],transitions:[]}).successor('a'),null)
})
test('malformed/dangling/duplicate/unreachable or cyclic sequence never yields a partial collection or mutates input',()=>{
 const variants=[{...sequence,entry:'missing'},{...sequence,script:'no'},{...sequence,version:2},
  {...sequence,scenes:[scene('a'),scene('a'),scene('c')]},
  {...sequence,scenes:[{...scene('a'),document:'https://wrong.example'},scene('b'),scene('c')]},
  {...sequence,scenes:[{...scene('a'),anchors:['entry','entry']},scene('b'),scene('c')]},
  {...sequence,transitions:[link('ab','a','b'),link('ab','b','c')]},
  {...sequence,transitions:[link('ab','a','missing'),link('bc','b','c')]},
  {...sequence,transitions:[link('ab','a','b','missing'),link('bc','b','c')]},
  {...sequence,transitions:[link('ab','a','a'),link('bc','b','c')]},
  {...sequence,transitions:[link('ab','a','b'),link('ac','a','c')]},
  {...sequence,transitions:[link('ab','a','b'),link('ba','b','a')]},
  {...sequence,scenes:[scene('a'),scene('b'),scene('c'),scene('d')],transitions:[link('ab','a','b'),link('cd','c','d'),link('dc','d','c')]},
  {...sequence,topology:'graph',transitions:[link('ab','a','b'),link('also-ab','a','b'),link('bc','b','c')]},
  {...sequence,topology:'graph',transitions:[link('ab','a','b')]},
  {...sequence,transitions:[{...link('ab','a','b'),mode:'teleport-script'},link('bc','b','c')]}]
 for(const invalid of variants){const before=JSON.stringify(invalid);assert.throws(()=>sceneCollection(invalid),/Invalid scene collection/);assert.equal(JSON.stringify(invalid),before)}
})
test('explicit graph allows intentional return and branch but never guesses ambiguous path',()=>{
 const c=sceneCollection({...sequence,topology:'graph',transitions:[...sequence.transitions,link('ac','a','c','branch'),link('ca','c','a')]})
 assert.equal(c.order,null);assert.deepEqual(c.outgoing('a').map(x=>x.id),['ab','ac']);assert.equal(c.successor('a'),null);assert.equal(c.transition('ac').to.scene,'c');assert.equal(c.successor('c').to.scene,'a')
})
