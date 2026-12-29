// Optional private example packager. Normal Studio build already mounts workspace.
import {readFileSync,writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {gzipSync} from 'node:zlib'
import {validate} from '../world.js'
import {workspaceHtml} from './bundle.mjs'
const test=process.argv.includes('--test')
const prefix='dist/'+(test?'test-':'')
const host=readFileSync(test?'dist/test-workspace.html':'dist/studio.html','utf8')
const files=process.argv.slice(2).filter(s=>s!=='--test')
const examples=files.map(file=>{
  const bytes=readFileSync(file)
  const {models,...world}=JSON.parse(bytes)
  validate(world)
  return {name:basename(file).replace(/\.json$/i,''),data:gzipSync(bytes).toString('base64')}
})
const output=await workspaceHtml(host,examples)
writeFileSync(prefix+'workspace.html',output)
console.log({host:Buffer.byteLength(host),examples:examples.length,total:Buffer.byteLength(output)})
