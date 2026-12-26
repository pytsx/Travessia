import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

// Run in the existing offline game browser test at a genuine rendered scene.
// Redraw only the finish pass, synchronously with identical HDR history,
// exposure, bloom, camera and overlay. No intervening game tick or new frame.
export async function capturePostLook(page, key, name, profile, {hands = false} = {}) {
  const before = await page.evaluate(key => {
    const d = lab[key].display
    const saved = { enabled: d.postprocessing, profile: d.postProfile ?? null, scale: d.scale }
    // Freeze resolution adaptation during this brief fixture, not gameplay.
    window.__lookCaptureAdapt = d.adapt
    d.adapt = () => 1
    d.setPostProfile(null)
    d.setPostprocessing(true)
    return saved
  }, key)
  try {
    await page.waitForFunction(key => {
      const d = lab[key].display
      return d.post?.samples >= 2 && d.scale === 1
    }, key)
    const proof = await page.evaluate(({key,profile}) => {
      const {display:d} = lab[key], {gl,post:p,cam} = d, ctx = gl.getContext()
      const output = gl.getRenderTarget(), frame = p.u.frame.value, material = p.triangle.material
      const history = p.history[1-p.index], width=history.width, height=history.height
      const hdr=new Float32Array(width*height*4)
      const read=()=>{const pixels=new Uint8Array(width*height*4);ctx.readPixels(0,0,width,height,ctx.RGBA,ctx.UNSIGNED_BYTE,pixels);return pixels}
      let a,b,neutral,candidate,again,changed=0,handPixels=0,handChanged=0,lumaA=0,lumaB=0,nonBlack=0
      const samples=p.samples, hud=document.querySelector('#hud')?.outerHTML
      const startError=ctx.getError()
      try {
        gl.setRenderTarget(history)
        ctx.readPixels(0,0,width,height,ctx.RGBA,ctx.FLOAT,hdr)
        const historyError=ctx.getError()
        if(historyError!==0)throw Error('HDR history readback '+historyError)
        gl.setRenderTarget(null)
        p.u.frame.value=history.texture
        p.triangle.material=p.passes.finish
        const draw=value=>{d.setPostProfile(value);gl.render(p.triangle,cam);return [read(),gl.domElement.toDataURL('image/png')]}
        ;[a,neutral]=draw(null)
        ;[b,candidate]=draw(profile)
        ;[again]=draw(null)
        for(let i=0;i<a.length;i+=4){
          const diff=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))
          if(diff>1)changed++
          if(hdr[i+3]<0){handPixels++;if(diff>0)handChanged++}
          const y=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2], z=.2126*b[i]+.7152*b[i+1]+.0722*b[i+2]
          if(y>3)nonBlack++
          lumaA+=y;lumaB+=z
        }
        return {neutral,candidate,width,height,samples,unchangedSamples:p.samples===samples,
          sameNeutral:a.every((v,i)=>v===again[i]),changed,handPixels,handChanged,nonBlack,
          meanLuma:[lumaA/(width*height),lumaB/(width*height)],hudUnchanged:hud===document.querySelector('#hud')?.outerHTML,
          startError,error:ctx.getError(),contextLost:ctx.isContextLost(),seed:lab.game.seed,chapter:lab.game.i}
      }finally{p.u.frame.value=frame;p.triangle.material=material;gl.setRenderTarget(output);d.setPostProfile(null)}
    }, {key,profile})
    assert.equal(proof.startError,0);assert.equal(proof.error,0);assert.equal(proof.contextLost,false)
    assert(proof.unchangedSamples && proof.sameNeutral && proof.hudUnchanged)
    assert(proof.nonBlack>proof.width*proof.height*.2, 'not a meaningful scene')
    assert(proof.changed>proof.width*proof.height*.05, 'profile must visibly affect world pixels')
    assert.equal(proof.handChanged,0,'first-person overlay pixels must remain exact')
    if(hands)assert(proof.handPixels>0,'capture must include native first-person overlay')
    const {neutral,candidate,...metadata}=proof
    mkdirSync('dist/post-look',{recursive:true})
    for(const [look,png] of Object.entries({neutral,candidate})){
      assert.match(png,/^data:image\/png;base64,/)
      writeFileSync(`dist/post-look/${name}-${look}.png`,Buffer.from(png.split(',')[1],'base64'))
    }
    writeFileSync(`dist/post-look/${name}.json`,JSON.stringify(metadata,null,2))
    console.log('Pós-processamento A/B · '+name,metadata)
  }finally{
    await page.evaluate(({key,before})=>{
      const d=lab[key].display
      d.adapt=window.__lookCaptureAdapt
      delete window.__lookCaptureAdapt
      d.scale=before.scale
      d.setPostProfile(before.profile)
      d.setPostprocessing(before.enabled)
      if(!before.enabled)d.resize()
    },{key,before})
  }
}
