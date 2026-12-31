// Keep the official runtime exactly as built. Supply the ecological project
// through the workspace's existing, inert examples slot.
import {readFile,writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {workspaceHtml} from './bundle.mjs'
import {validate} from '../world.js'
const out='dist/ecology/'
const doc=validate(JSON.parse(await readFile(out+'Vale-das-Aguas.json','utf8')))
const data=gzipSync(Buffer.from(JSON.stringify(doc))).toString('base64')
const html=await workspaceHtml(await readFile('dist/studio.html','utf8'),[{name:'Vale das Águas',data}])
await writeFile(out+'Travessia-Ambientes-Studio.html',html)
