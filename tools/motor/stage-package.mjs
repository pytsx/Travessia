// Stage a portable package without duplicating immutable large assets.
import {mkdirSync,linkSync,copyFileSync,readFileSync,writeFileSync,existsSync,constants} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
const out=process.argv[2]??'dist/Travessia-Studio-R6'
if(existsSync(out))throw Error('Escolha uma pasta de distribuição nova.')
mkdirSync(out,{recursive:true})
const names={
 'Travessia-Studio.html':'dist/studio.html',
 'Treinar.cmd':'tools/motor/Treinar.cmd',
 'trainer.py':'tools/motor/trainer.py',
 'recovery.py':'tools/motor/recovery.py',
 'rescue.json':'docs/articulated/neural/rescue.json',
 'recovery.json':'docs/articulated/neural/recovery.json',
 'rise-train.json':'docs/articulated/neural/rise-train.json',
 'learning.py':'tools/motor/learning.py',
 'seed.json':'docs/articulated/neural/seed.json',
 'responsive.json':'docs/articulated/neural/responsive.json',
 'mocap.gz':'engine/assets/mocap.gz',
 'LEIA-ME.txt':'tools/motor/LEIA-ME.txt',
 'Licenca-CMU.txt':'engine/licenses/CMU.txt'
}
const manifest={}
for(const [name,source] of Object.entries(names)){
 const target=join(out,name)
 try{linkSync(source,target)}catch{copyFileSync(source,target,constants.COPYFILE_EXCL)}
 manifest[name]=createHash('sha256').update(readFileSync(target)).digest('hex')
}
writeFileSync(join(out,'SHA256.json'),JSON.stringify(manifest,null,2)+'\n')
console.log(JSON.stringify({directory:out,files:Object.keys(manifest).length}))
