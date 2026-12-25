// meSpeak (GPL) runs separately. The game sends text, the worker returns PCM WAV.
import synth from 'mespeak'
import config from 'mespeak/src/mespeak_config.json'
import pt from 'mespeak/voices/pt.json'
synth.loadConfig(config)
synth.loadVoice(pt)
const voices = [
  ['m3', 39, 156],
  ['f3', 53, 165],
  ['m4', 28, 144],
  ['f4', 47, 154],
  ['m1', 44, 145],
  ['m5', 26, 148],
]
self.onmessage = ({ data: { id, text, speaker } }) => {
  const [variant, pitch, speed] = voices[speaker] || voices[0]
  try {
    const buffer = synth.speak(text, {
      voice: 'pt',
      variant,
      pitch,
      speed,
      rawdata: 'arraybuffer',
      amplitude: 100,
    })
    self.postMessage({ id, buffer }, [buffer])
  } catch (error) {
    self.postMessage({ id, error: String(error) })
  }
}
