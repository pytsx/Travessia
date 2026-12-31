// One shell build shared by production and private review artifacts.
// Keep shell/style outside the native runtime and the head captured on publish.
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {blank,kinds} from '../world.js'
import {snapSteps} from '../transform.js'
const root='studio/workspace/'
export async function workspaceHtml(host,examples=[]){
  if(!host.endsWith('</body></html>')||!host.includes('id="studio-runtime"'))
    throw Error('Compile o Studio correspondente antes de gerar o workspace.')
  // Production already includes the shell; private example packaging replaces
  // only the inert examples payload, never installs a second mount.
  const data='<script id="ws-examples" type="application/json">'+JSON.stringify(examples).replaceAll('<','\\u003c')+'</script>'
  if(host.includes('id="ws-style"')){
    if(!host.includes('id="ws-examples"'))throw Error('Workspace incompleto.')
    return host.replace(/<script id="ws-examples" type="application\/json">[^<]*<\/script>/,()=>data)
  }
  const {outputFiles,metafile}=await build({
    entryPoints:[root+'shell.js'],bundle:true,write:false,metafile:true,target:'es2022',minify:true,
    define:{__CATALOG__:JSON.stringify({kinds,snapSteps,empty:blank()})}
  })
  for(const path of Object.keys(metafile.inputs))
    if(path!=='<define:__CATALOG__>'&&path!=='studio/history.js'&&!path.startsWith(root))throw Error('O shell deve consumir apenas o host pronto. '+path)
  const shell='<style id="ws-style">'+readFileSync(root+'shell.css','utf8')+readFileSync(root+'adventure.css','utf8')+
    '</style><script id="ws-runtime">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'
  const boot='<style id="ws-entrance">body:not(.ws-ready)>:not(script){visibility:hidden}body:not(.ws-ready)::before{content:"Travessia  ·  Preparando o mundo…";position:fixed;inset:0;display:grid;place-items:center;background:#121a22;color:#f6c682;font:500 15px system-ui}</style>'
  return host.slice(0,-14).replace('</head>',boot+'</head>')+data+shell+'</body></html>'
}
