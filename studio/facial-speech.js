import { spatialAudio, createAudioCues } from '@travessia/engine'
import { speechTrack } from '@travessia/engine/facial'
import { speak, voiceMarkers, voiceSampleRate } from '@travessia/engine/procedural-voice'

// The audition uses the game's procedural voice on the existing mixer.
export function previewVoice() {
  let context, mixer, cues, active, token = 0
  const buffers = new Map()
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
    if (!buffers.has(clip.id)) {
      const pcm = speak(clip.caption,clip.speaker,clip.duration)
      const buffer = context.createBuffer(1,pcm.length,voiceSampleRate)
      buffer.copyToChannel(pcm,0)
      buffers.set(clip.id,{buffer,track:speechTrack(buffer,{duration:clip.duration,markers:voiceMarkers(clip.caption,clip.duration)})})
    }
    const {buffer,track:sample} = buffers.get(clip.id)
    cues = createAudioCues(mixer,{speech:{category:'voice',anchor:'listener',priority:1,
      asset:()=>buffer, options:{duration:clip.duration,level:1.5}}},{limit:1})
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
      buffers.clear()
    },
  }
}
