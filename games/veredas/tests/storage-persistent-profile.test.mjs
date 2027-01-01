import test from 'node:test'
import assert from 'node:assert/strict'
import {access,readdir,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {openGroundPersistenceContext} from './storage-diagnostic.mjs'

const options={executablePath:'explicit-browser',args:['--enable-webgl','--enable-unsafe-swiftshader'],viewport:{width:1280,height:800},offline:true}
function mock({initial=true,launchError,anchorError,closeError}={}){
  let profile,anchors=0,closes=0,launches=0
  const context={
    pages:()=>initial?[{url:()=> 'about:blank'}]:[],
    async newPage(){anchors++;if(anchorError)throw anchorError;return {url:()=> 'about:blank'}},
    async close(){closes++;await access(profile);if(closeError)throw closeError}
  }
  const chromium={async launchPersistentContext(path,opts){
    launches++;profile=path;assert.deepEqual(opts,options)
    assert.deepEqual(await readdir(path),[],'profile must be fresh and empty')
    if(launchError)throw launchError
    await writeFile(join(path,'mock-browser-owned-profile'),'profile')
    return context
  }}
  return {chromium,context,get profile(){return profile},get anchors(){return anchors},get closes(){return closes},get launches(){return launches}}
}
test('fresh persistent offline browser profiles are unique, anchored and removed only after close',async()=>{
  const a=mock(),b=mock({initial:false})
  const first=await openGroundPersistenceContext(a.chromium,options),second=await openGroundPersistenceContext(b.chromium,options)
  try{
    assert.equal(first.context,a.context);assert.equal(second.context,b.context)
    assert.notEqual(a.profile,b.profile);assert.equal(a.anchors,0);assert.equal(b.anchors,1)
    assert.equal(a.launches,1);assert.equal(b.launches,1)
    await access(a.profile);await access(b.profile)
    await Promise.all([first.close(),first.close()]);assert.equal(a.closes,1)
    await assert.rejects(()=>access(a.profile),{code:'ENOENT'})
    await access(b.profile)
  }finally{await first.close();await second.close()}
  assert.equal(b.closes,1);await assert.rejects(()=>access(b.profile),{code:'ENOENT'})
})
test('launch or anchor failure rejects with original error and cleans isolated profile',async()=>{
  for(const kind of ['launchError','anchorError']){
    const error=new Error(kind),x=mock({initial:false,[kind]:error})
    await assert.rejects(()=>openGroundPersistenceContext(x.chromium,options),e=>e===error)
    assert.equal(x.closes,Number(kind==='anchorError'))
    await assert.rejects(()=>access(x.profile),{code:'ENOENT'})
  }
})
test('failed browser close does not remove potentially live profile or silently retry',async()=>{
  const error=new Error('close failed'),x=mock({closeError:error})
  const owner=await openGroundPersistenceContext(x.chromium,options)
  try{
    await assert.rejects(()=>owner.close(),e=>e===error);await assert.rejects(()=>owner.close(),e=>e===error)
    assert.equal(x.closes,1);await access(x.profile)
  }finally{await rm(x.profile,{recursive:true,force:true})}
})
test('primary initialization failure and failed close both surface; live profile retained',async()=>{
  const primary=new Error('anchor unavailable'),cleanup=new Error('close unavailable'),x=mock({initial:false,anchorError:primary,closeError:cleanup})
  try{
    await assert.rejects(()=>openGroundPersistenceContext(x.chromium,options),error=>{
      assert(error instanceof AggregateError);assert.deepEqual(error.errors,[primary,cleanup]);return true
    })
    await access(x.profile);assert.equal(x.closes,1)
  }finally{await rm(x.profile,{recursive:true,force:true})}
})
