// Opt-in actual GPU A/B of the extracted production Divina soil generator.
// Baseline source from explicit Git ref, both real material hooks, same field,
// native texture bytes, same Display/camera/environment. No fake game frame.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const ref=process.argv[2]||'8067c2fcffd0345bd0f37d6f9b02a2e18e72b920'
const old=execFileSync('git',['show',ref+':games/divina-comedia/src/paisagem.js'],{encoding:'utf8'})
const baseline=old.slice(old.indexOf('function* soilSteps'),old.indexOf('function current')).trim()
const contents=`
import * as T from '@travessia/engine/three'
import {clamp} from '@travessia/engine'
import {Display,configureSceneAtmosphere,enableLayeredAtmosphere,sectors,wetFinish,atmosphereDome,volume,sceneLighting} from '@travessia/engine/graphics'
import {loadTerrainTexturePack} from '@travessia/engine/terrain-textures'
import {relief,extent,resolution} from './games/divina-comedia/src/relevo.js'
import {soilSteps as candidate} from './games/divina-comedia/src/paisagem.js'
const before=${baseline}
export async function probe(){
 const canvas=document.createElement('canvas');document.body.append(canvas)
 const display=new Display(canvas,{quality:0,postprocessing:false,fov:62,far:180})
 const gl=display.gl.getContext()
 const scene=new T.Scene(),clouds=volume(),sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]})
 const {rig}=sceneLighting(scene,{quality:0,span:48,range:34,fog:{color:0xa1bdce,density:.016,layer:{height:34,variation:.1,frequency:.035,strength:.82}},sunlight:{color:0xffebc8,intensity:2.7,fill:0xbad8fa,ground:0x50514a,ambient:1.15,strength:.22}},{sky,quality:0})
 const pack=await loadTerrainTexturePack()
 const tiles=[pack.rocky,pack.rocky,pack.rocky,pack.rocky,pack.forest,pack.moss,pack.rocky]
 const field=relief(0,17836),game={i:0,field,obstacles:[{x:1.25,z:-2.5,r:.9},{x:extent-.2,z:-extent+.2,r:1}],environment:{wet:0}}
 const camera=display.cam;camera.position.set(4,field.height(4,8)+2.1,8);camera.lookAt(0,field.height(0,-8)+.27,-8)
 function produce(fn){
  let mesh
  const a={tex:{tiles},mesh(s,g,m){mesh=new T.Mesh(g,m);s.add(mesh);mesh.receiveShadow=true;return mesh}}
  const iter=fn(scene,a,game,undefined)
  let done=iter.next();while(!done.done)done=iter.next()
  camera.updateMatrixWorld();done.value(camera)
  mesh.castShadow=false;enableLayeredAtmosphere(scene);rig.invalidate()
  display.render(scene,camera)
  // Capture directly from the just-completed actual draw before compositor.
  const bytes=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
  const result={pixels:Array.from(bytes),png:canvas.toDataURL('image/png'),error:gl.getError(),draws:display.gl.info.render.calls,triangles:display.gl.info.render.triangles,width:canvas.width,height:canvas.height}
  scene.remove(mesh);mesh.material.dispose();mesh.geometry.dispose()
  return result
 }
 const a=produce(before),b=produce(candidate)
 rig.dispose();sky.dispose();clouds.dispose();Object.values(pack).forEach(t=>t.dispose());display.dispose()
 let max=0,different=0,total=0
 for(let i=0;i<a.pixels.length;i++){const d=Math.abs(a.pixels[i]-b.pixels[i]);max=Math.max(max,d);different+=d!==0;total+=d}
 delete a.pixels;delete b.pixels
 return {a,b,max,different,mean:total/(a.width*a.height*4)}
}`
const bundle=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,format:'iife',globalName:'fixture',write:false,loader:{'.webp':'dataurl'}})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
 const page=await browser.newPage({viewport:{width:640,height:360},offline:true}),errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 const r=await page.evaluate(()=>fixture.probe()),out=resolve(process.env.TERRAIN_AB_OUTPUT||'dist/terrain-surface-ab')
 await mkdir(out,{recursive:true})
 for(const [name,frame] of Object.entries({before:r.a,after:r.b})){await writeFile(resolve(out,name+'.png'),Buffer.from(frame.png.split(',')[1],'base64'));delete frame.png}
 console.log(JSON.stringify(r))
 await writeFile(resolve(out,'metrics.json'),JSON.stringify({...r,errors,network},null,2))
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 assert.equal(r.a.error,0);assert.equal(r.b.error,0);assert.equal(r.a.draws,r.b.draws);assert.equal(r.a.triangles,r.b.triangles)
 assert.equal(r.max,0,'actual raster output must be pixel-identical')
 console.log('Native baseline/candidate Divina terrain raster equal.')
}finally{await browser.close()}
