// studio/toy/sound.ts · 기기에서 짧게 합성하는 효과음
let context: AudioContext | undefined;
let enabled = false;

export function switchSound(): boolean {
  if (!enabled) {
    try {
      context ??= new AudioContext();
      void context.resume().catch(() => { enabled = false; });
    } catch {
      return false;
    }
  }
  enabled = !enabled;
  effect('bubble');
  return enabled;
}

export function effect(kind: 'bubble' | 'paper' | 'splash'): void {
  if (!enabled || !context) return;
  const t = context.currentTime;
  const level = context.createGain();
  level.connect(context.destination);
  if (kind === 'bubble') {
    const pop = context.createOscillator();
    pop.connect(level);
    pop.frequency.setValueAtTime(300, t);
    pop.frequency.exponentialRampToValueAtTime(820, t + .08);
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(.14, t + .012);
    level.gain.exponentialRampToValueAtTime(.0001, t + .115);
    pop.start(t);
    pop.stop(t + .12);
  } else {
    const seconds = kind === 'paper' ? .28 : .18;
    const noise = context.createBuffer(1, Math.ceil(seconds * context.sampleRate), context.sampleRate);
    const channel = noise.getChannelData(0);
    // A repeatable wide-band rustle, independent of the toy's state and replay.
    let r = 391;
    for (let i = 0; i < channel.length; ++i) {
      r = (Math.imul(48271, r) + 1) >>> 0;
      channel[i] = r / 2147483648 - 1;
    }
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(kind === 'paper' ? 820 : 2400, t);
    filter.frequency.exponentialRampToValueAtTime(kind === 'paper' ? 2500 : 650, t + seconds);
    const source = context.createBufferSource();
    source.buffer = noise;
    source.connect(filter).connect(level);
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(.19, t + seconds * .25);
    level.gain.exponentialRampToValueAtTime(.0001, t + seconds);
    source.start(t);
  }
}
