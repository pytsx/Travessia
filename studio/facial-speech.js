import { spatialAudio, createAudioCues } from '@travessia/engine'
import { speechTrack } from '@travessia/engine/facial'

// A single listener cue on the existing mixer. No synthesis, microphone,
// second player, timer events or copied recording in the exported recipe.
export function previewVoice(builtGame) {
  let context, mixer, cues, active, token = 0
  const decoded = new Map()
  function stop() {
    ++token
    active = null
    cues?.dispose()
    cues = null
  }
  async function play(clip) {
    stop()
    const id = token
    context ??= new AudioContext()
    await context.resume()
    if (id !== token) return
    mixer ??= spatialAudio(context.destination,{limit:1})
    if (!mixer) throw Error('Mixagem indisponível neste navegador.')
    if (!decoded.has(clip.id)) {
      const html = await builtGame(clip.game)
      if (id !== token) return
      const bytes = Uint8Array.from(atob(html.slice(clip.start,clip.start+clip.length)),c=>c.charCodeAt(0))
      const audio = await context.decodeAudioData(bytes.buffer)
      if (id !== token) return
      decoded.set(clip.id,audio)
    }
    const buffer = decoded.get(clip.id)
    const sample = speechTrack(buffer,clip)
    cues = createAudioCues(mixer,{speech:{category:'voice',anchor:'listener',priority:1,
      asset:()=>buffer, options:{offset:clip.offset,duration:clip.duration,level:1.5}}},{limit:1})
    const start = context.currentTime
    const event = cues.emit({id:'preview-'+id,emitter:'portrait',cue:'speech',at:start})
    if (event.status !== 'played') throw Error('Fala indisponível.')
    active = {sample,start,id:event.id}
    return true
  }
  return {
    play, stop,
    sample() {
      if (!active) return null
      const frame = mixer.has(active.id) && active.sample(context.currentTime-active.start)
      if (!frame) stop()
      return frame || null
    },
    dispose() {
      stop()
      mixer?.dispose()
      context?.close()
      context = mixer = null
      decoded.clear()
    },
  }
}
