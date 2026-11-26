let audio;
let noise;
let mix;
let rollGain;
let rollPan;
const gains = { cue: .16, ball: .145, rail: .10, pocket: .15 };
const tones = { cue: 620, ball: 1420, rail: 258, pocket: 121 };
const lengths = { cue: .067, ball: .052, rail: .083, pocket: .16 };

export function unlockSound() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate / 4, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    mix = audio.createDynamicsCompressor();
    mix.threshold.value = -16;
    mix.ratio.value = 4;
    mix.connect(audio.destination);
    const reflection = audio.createDelay(.25);
    reflection.delayTime.value = .047;
    const reflectionGain = audio.createGain();
    reflectionGain.gain.value = .135;
    mix.connect(reflection).connect(reflectionGain).connect(audio.destination);

    const roll = audio.createBufferSource();
    roll.buffer = noise;
    roll.loop = true;
    const cloth = audio.createBiquadFilter();
    cloth.type = 'bandpass';
    cloth.frequency.value = 232;
    cloth.Q.value = .73;
    rollGain = audio.createGain();
    rollGain.gain.value = 0;
    rollPan = audio.createStereoPanner();
    roll.connect(cloth).connect(rollGain).connect(rollPan).connect(mix);
    roll.start();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}

export function playSound({ type, strength, x }) {
  if (audio?.state !== 'running') return;
  const time = audio.currentTime;
  const end = time + lengths[type];
  const amplitude = gains[type] * (type === 'pocket' ? .77 : Math.min(1, Math.sqrt(strength / 520)));
  const gain = audio.createGain();
  gain.gain.setValueAtTime(Math.max(.0002, amplitude), time);
  gain.gain.exponentialRampToValueAtTime(.0001, end);
  const pan = audio.createStereoPanner();
  pan.pan.value = Math.max(-.65, Math.min(.65, (x - 500) / 660));
  gain.connect(pan).connect(mix);
  const grit = audio.createBufferSource();
  const band = audio.createBiquadFilter();
  grit.buffer = noise;
  band.type = 'bandpass';
  band.frequency.value = tones[type] * 1.7;
  band.Q.value = type === 'ball' ? 2.2 : .8;
  grit.connect(band).connect(gain);
  grit.start(time, 0, lengths[type]);
  const knock = audio.createOscillator();
  knock.type = type === 'ball' ? 'triangle' : 'sine';
  knock.frequency.setValueAtTime(tones[type] + strength * .1, time);
  knock.frequency.exponentialRampToValueAtTime(tones[type] * .47, end);
  knock.connect(gain);
  knock.start(time);
  knock.stop(end);
}

export function rollingSound(balls = []) {
  if (audio?.state !== 'running') return;
  let speed = 0;
  let position = 0;
  for (const ball of balls) {
    if (ball.out) continue;
    const motion = Math.min(450, Math.hypot(ball.vx ?? 0, ball.vy ?? 0));
    speed += motion;
    position += motion * (ball.x - 500);
  }
  rollGain.gain.setTargetAtTime(Math.min(.042, speed * .000038), audio.currentTime, .045);
  rollPan.pan.setTargetAtTime(speed ? Math.max(-.7, Math.min(.7, position / speed / 670)) : 0, audio.currentTime, .05);
}

export function playResultSound(won) {
  if (audio?.state !== 'running') return;
  const notes = won ? [329.63, 440, 554.37, 659.25] : [261.63, 220, 164.81];
  for (const [index, frequency] of notes.entries()) {
    const start = audio.currentTime + index * (won ? .09 : .15);
    const end = start + .46;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = won ? 'triangle' : 'sine';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.0001, start);
    volume.gain.exponentialRampToValueAtTime(won ? .092 : .075, start + .035);
    volume.gain.exponentialRampToValueAtTime(.0001, end);
    tone.connect(volume).connect(mix);
    tone.start(start);
    tone.stop(end);
  }
}
