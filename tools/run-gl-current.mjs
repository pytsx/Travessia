// Private diagnostic orchestrator. Both browser arms on the SAME fresh
// Windows host, one compilation, exact original fixture commands and
// existing engine/test settings. No retry/fallback or ignored error.
import assert from 'node:assert/strict'
import {spawnSync,execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readdirSync,copyFileSync,renameSync,readFileSync,statSync} from 'node:fs'
import {resolve,join,basename} from 'node:path'
import {createHash} from 'node:crypto'
const suites=Object.freeze({
 objective:{sha:'f045013f00e5543f7181cfe5ecca8f60403af506',tree:'f921b540f68aea2c2d3af6d1e91c162a04dc35eb',entry:[
  'studio/workspace/objective-progression-browser.mjs',
  'studio/workspace/glb-operation-browser.mjs'
 ]},
 authoring:{sha:'12eedc2335248436fc1a715899ced6f987c42bc5',tree:'232819bf2b14ba42c91c70bc806d97b6c4692d23',entry:[
  'studio/workspace/gl-lifecycle-browser.mjs',
  'studio/workspace/authoring-browser.mjs',
  'studio/workspace/browser.mjs',
  'studio/workspace/editor-tabs-browser.mjs',
  'studio/workspace/behavior-browser.mjs',
  'tools/studio-camera-slope-browser.mjs'
 ]}
})
const suite=suites[process.env.GL_DIAGNOSTIC_SUITE]
assert.ok(suite,'explicit original suite required')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),suite.sha)
assert.equal(git('rev-parse','HEAD^{tree}'),suite.tree)
assert.equal(git('diff','--name-only','HEAD'),'','tracked source unchanged')
assert.ok(process.env.GL_INSTALLED&&process.env.GL_PINNED)
const raw='tools/webgl-default-surface-browser.mjs',observer='tools/gl-current-observer.mjs'
assert.equal(git('hash-object',raw),'74facc4985cd3b19bcb273e0bd937b1c2dee8021')
const baseline=resolve('dist-compiled-original'),output=resolve('ci-gl-evidence')
mkdirSync(output,{recursive:true})
renameSync('dist',baseline)
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const compiled=readdirSync(baseline).filter(p=>p.endsWith('.html')).sort().map(name=>({name,bytes:statSync(join(baseline,name)).size,sha256:sha(join(baseline,name))}))
assert.ok(compiled.some(x=>x.name==='studio.html'))
const arms=[
 {id:'installed-159',expected:'159.0.8154.59',bin:process.env.GL_INSTALLED},
 {id:'pinned-141',expected:'141.0.7390.37',bin:process.env.GL_PINNED}
]
if(process.env.GL_DIAGNOSTIC_SUITE==='authoring')arms.reverse() // counterbalance order across exact suite jobs
const summary={source:suite.sha,tree:suite.tree,compiled,imageOS:process.env.ImageOS,imageVersion:process.env.ImageVersion,arms:[]}
const save=()=>writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2))
function run(path,env,row,{probe=false}={}){
 const start=performance.now()
 // Preserve actual original command/args. The preload observes only pinned
 // version/backend, same options object passed to actual Playwright launch.
 const args=probe?[observer,'--probe']:['--import','./'+observer,path]
 const r=spawnSync(process.execPath,args,{env,stdio:'inherit'})
 const receipt={path,probe,exit:r.status,signal:r.signal??null,error:r.error?String(r.error):null,elapsedMs:performance.now()-start}
 row.commands.push(receipt);save();console.log('GL diagnostic command',JSON.stringify(receipt))
 return r.status===0&&!r.error
}
function keepProof(dir,out){
 mkdirSync(out,{recursive:true})
 for(const ent of readdirSync(dir,{withFileTypes:true})){
  const from=join(dir,ent.name),to=join(out,ent.name)
  if(ent.isDirectory())keepProof(from,to)
  else if(/\.(png|json|log|txt)$/i.test(ent.name))copyFileSync(from,to)
 }
}
for(const arm of arms){
 const row={id:arm.id,expected:arm.expected,exeSha256:sha(arm.bin),commands:[]};summary.arms.push(row);save()
 mkdirSync('dist',{recursive:true})
 for(const item of compiled){const at=join('dist',item.name);copyFileSync(join(baseline,item.name),at);assert.equal(sha(at),item.sha256)}
 const evidence=join(output,arm.id),env={...process.env,CHROME_BIN:arm.bin,GL_DIAGNOSTIC_EXPECTED:arm.expected,
  GL_DIAGNOSTIC_WITNESS:join(evidence,'renderer'),WEBGL_DIAGNOSTIC_OUT:join(evidence,'raw')};
 // A failed capability/version preflight is not a fallback permission.
 // Still run the OTHER independent arm, retaining the failed result.
 try{
  const capable=run(observer,env,row,{probe:true})
  if(capable){
   run(raw,env,row)
   // Diagnostic only: execute each exact strict command once and record
   // every exit, even if an earlier command failed. Real required gate
   // remains unchanged and this diagnostic overall fails on ANY failure.
   for(const path of suite.entry){
    const commandEnv={...env}
    if(path==='tools/studio-camera-slope-browser.mjs')commandEnv.STUDIO_SLOPE_RELEASE='1'
    run(path,commandEnv,row)
   }
  }
 }finally{
  keepProof('dist',join(evidence,'product'))
  renameSync('dist',resolve('dist-'+arm.id))
  row.complete=row.commands.length===suite.entry.length+2
  row.success=row.complete&&row.commands.every(x=>x.exit===0&&!x.error)
  save()
 }
}
assert.equal(git('diff','--name-only','HEAD'),'','tracked source unchanged')
assert.equal(summary.arms.length,2)
console.log('GL A/B result',JSON.stringify(summary.arms.map(a=>({id:a.id,complete:a.complete,success:a.success,commands:a.commands.map(c=>[basename(c.path),c.exit,c.elapsedMs])}))))
assert.ok(summary.arms.every(a=>a.success),'Diagnostic contains at least one failed strict arm; no required gate changed; inspect per-arm receipts')
