// Development-only player. Same bindings and build pipeline, enabling the
// official instrumentation solely for the native all-bridges browser suite.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {assemble,adventureCodec} from '../studio/workspace/adventure-document.js'
import {storageScope} from '../games/divina-comedia/campaign.js'
import {adventureAssets,template} from './adventure-build.mjs'
const d=adventureCodec(template).load(readFileSync(process.argv[2],'utf8'))
const components=await adventureAssets({test:true})
function decode(name){
 return gunzipSync(Buffer.from(components.split('id="adv-'+name+'">')[1].split('</script>')[0],'base64')).toString()
}
process.env.BRIDGE_TEST_HTML='dist/adventure-qa.html'
process.env.BRIDGE_SAVE_PREFIX=storageScope(d)
writeFileSync(process.env.BRIDGE_TEST_HTML,assemble(d,decode('code'),JSON.parse(decode('resources'))))
await import('../games/divina-comedia/tests/all-bridges-browser.mjs')
