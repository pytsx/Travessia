// Focused, unchanged real E2E rank sequence (no manual physics stepping).
// Native free-mode setup uses the same chapter, seed, storm, quality and
// authentic input as the canonical browser journey.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
import {checkRankVignette} from '../games/divina-comedia/tests/rank-vignette-browser.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
 const page=await browser.newPage({viewport:{width:860,height:520},offline:true})
 await installNativeSilentSink(page)
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 page.setDefaultTimeout(90000)
 await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+'?fps=1')
 await page.waitForFunction(()=>window.lab)
 await page.evaluate(()=>{lab.settings.quality=0;lab.settings.postprocessing=false;lab.settings.third=false})
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{void lab.begin(data)},{...fresh('Rank diagnostic',true),chapter:2,seeds:{2:234892}})
 await page.waitForFunction(()=>lab.game?.i===2&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 await page.evaluate(()=>lab.game.climate.set('storm'))
 await page.waitForFunction(()=>lab.game.climate.state.rain>.5,null,{polling:100})
 const out=process.env.SNAP_DIR??'dist/rank-release-diagnostics'
 await checkRankVignette(page,out,{id:'ice',third:true})
 await checkRankVignette(page,out,{id:'fire',third:false})
 assert.deepEqual(errors,[])
 console.log('Native rank release diagnostic PASS')
}finally{await browser.close()}
