import { build } from 'esbuild'
import { Color, Group, Vector3 } from 'three'

const {outputFiles:[out]} = await build({
  entryPoints:['engine/src/humans.js'], loader:{'.gz':'binary','.webp':'empty'},
  bundle:true, write:false, platform:'node', format:'esm',
})
const humans = await import('data:text/javascript;base64,' + Buffer.from(out.contents).toString('base64'))
const data = await humans.actors()
export function nativeHands(model) {
  const source = data[model], rig = humans.humanRig(new Group(), source)
  const mesh = humans.fittedOutfit(rig, source, {
    coat:new Color(), trousers:new Color(), skin:new Color(), shoes:new Color(),
  })
  const motion = humans.humanMotion(rig, data.clips, {keys:['idle']})
  const view = humans.firstPersonViewmodel(rig, data.clips)
  function reset() {
    motion.sample({idle:1}, 0, null)
    rig.root.updateWorldMatrix(true,true)
    view.capture(0,{speed:0, move:0, run:0, phase:0, bank:0},{},false)
  }
  const groups = {l:[],r:[]}
  for (let i=0; i<source.points.length/3; i++) {
    let weight=0, name
    for (let k=4*i; k<4*i+4; k++) {
      if (source.weights[k] > weight) {
        weight=source.weights[k]
        name=rig.skeleton.bones[source.joints[k]].name
      }
    }
    if (/^(hand|index|middle|ring|pinky|thumb)_/.test(name)) groups[name.at(-1)].push([i,name])
  }
  function vertices(side, first=false) {
    const body = first ? view.root.children.find(n=>n.isSkinnedMesh) : mesh
    ;(first ? view : rig).root.updateWorldMatrix(true,true)
    return groups[side].map(([i,name]) => {
      const p = new Vector3().fromBufferAttribute(body.geometry.attributes.position,i)
      body.applyBoneTransform(i,p)
      body.localToWorld(p)
      p.joint=name
      return p
    })
  }
  return {rig, view, reset, vertices, bones:rig.bones, clips:data.clips}
}
