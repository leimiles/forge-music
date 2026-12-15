import {encodeAudioBufferToWav} from './audioEngine';

// Four bars of synthesized plucks and sustained bass at 80 BPM.
export function createExample(): File {
  const sampleRate = 32000;
  const buffer = new AudioBuffer({length: 12 * sampleRate, sampleRate, numberOfChannels: 2});
  const notes = [62, 69, 74, 77, 81, 77, 74, 69, 58, 65, 70, 74, 77, 74, 70, 65,
    53, 60, 65, 69, 72, 69, 65, 60, 60, 67, 72, 76, 79, 76, 72, 67];
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    const pitch = (key: number) => 2 * Math.PI * 440 * 2 ** ((key - 69) / 12);
    notes.forEach((note, i) => {
      const base = pitch(note);
      const bass = pitch(note - 24);
      const offset = i * 0.375 * sampleRate;
      for (let j = 0; j < Math.min(data.length - offset, 3 * sampleRate); j++) {
        const t = j / sampleRate;
        const attack = Math.min(1, t * 100);
        const pan = channel === i % 2 ? 0.22 : 0.14;
        const pluck = pan * attack * Math.exp(-3 * t) *
          (Math.sin(base * t) + 0.22 * Math.sin(2.001 * base * t));
        const pad = i % 8 === 0 ? 0.17 * Math.sin(Math.PI * t / 3) *
          (Math.sin(bass * t) + Math.sin(bass * 1.5 * t)) : 0;
        data[offset + j] += (pluck + pad) * Math.min(1, (data.length - offset - j) / 2000);
      }
    });
  }
  return new File([encodeAudioBufferToWav(buffer)], '夜航 · 合成示例.wav', {type: 'audio/wav'});
}
