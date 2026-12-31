// Run against a separate checkout that exposes layout(i,seed,genesis).
// Export observations at main's actual sites. Never transplant terrain,
// scenery, clocks, saves or simulation code between revisions.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {rockSites,readRockHistory} from '../games/divina-comedia/src/rock-study.js'
const [root,file,key='234890']=process.argv.slice(2)
if(!root||!file)throw Error('Usage: node tools/rock-history.mjs checkout project.json [seed]')
const seed=Number(key),chapter=0
const {layout:formed}=await import(pathToFileURL(resolve(root,'games/divina-comedia/src/mundo.js')))
const map=layout(chapter,seed),{field}=formed(chapter,seed,1)
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
const channels=['rock','water','exposure','weathering','wear','rainWear','riverWear','windWear','windLoadX','windLoadZ','sediment','moisture','reserve','moss']
const sites=rockSites(map).map(({x,z})=>{
 const sample=field.genesis.sampleAt(x,z)
 return {x,z,...Object.fromEntries(channels.map(k=>[k,sample[k]]))}
})
const doc={version:1,seed,chapter,revision,age:field.genesis.age,sites}
readRockHistory(doc)
writeFileSync(file,JSON.stringify(doc,null,2)+'\n')
console.log(revision,sites.length,doc.age)
