import { spatialAudio, createAudioCues } from '@travessia/engine'
import { speechTrack } from '@travessia/engine/facial'
import { neuralVoice, embeddedVoice } from '@travessia/engine/neural-voice'

// The audition uses the game's neural voice on the existing mixer.
export function previewVoice(builtGame) {
  let context, mixer, cues, active, token = 0
  let client
  function stop() {
    ++token
    client?.cancel()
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
    if (!client) {
      const html = embeddedVoice(await builtGame('divina-comedia'))
      if (id !== token) return
      client = neuralVoice(context,{html})
    }
    const result = await client.request(clip.caption,clip.speaker)
    if (id !== token || !result) return
    const {buffer,markers} = result
    const sample = speechTrack(buffer,{phonetic:true,markers})
    cues = createAudioCues(mixer,{speech:{category:'voice',anchor:'listener',priority:1,
      asset:()=>buffer, options:{duration:buffer.duration,level:1.5}}},{limit:1})
    const start = context.currentTime
    const event = cues.emit({id:'preview-'+id,emitter:'portrait',cue:'speech',at:start})
    if (event.status !== 'played') throw Error('Fala indisponível.')
    active = {sample,start,id:event.id}
    return buffer.duration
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
      client?.dispose()
      client = null
    },
  }
}
