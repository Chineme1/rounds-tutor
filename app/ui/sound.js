// Steady background sound for studying, made in the browser. No files, no streaming.

export const SOUNDS = { off: 'No sound', brown: 'Low hum', rain: 'Rain', waves: 'Waves' };

let ctx = null; let playing = null;

function noise(brown) {
  const n = ctx.sampleRate * 6; const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w * 0.5;
    }
    // Blend the end into the start so the loop has no click.
    const fade = Math.floor(ctx.sampleRate * 0.25);
    for (let i = 0; i < fade; i++) { const k = i / fade; d[n - fade + i] = d[n - fade + i] * (1 - k) + d[i] * k; }
    d.copyWithin(0, fade); d.fill(0, n - fade);
  }
  return { buf, end: 6 - 0.25 };
}

export function stopSound() {
  if (!playing) return;
  const { out, nodes } = playing; playing = null;
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  setTimeout(() => { nodes.forEach((x) => { try { x.stop(); } catch { /* already stopped */ } }); out.disconnect(); }, 1200);
}

export function playSound(kind) {
  stopSound();
  if (kind === 'off' || !SOUNDS[kind]) return;
  ctx ||= new AudioContext(); ctx.resume();
  const { buf, end } = noise(kind !== 'rain');
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopEnd = end;
  const out = ctx.createGain(); out.gain.value = 0;
  const filter = ctx.createBiquadFilter(); const nodes = [src];
  if (kind === 'rain') { filter.type = 'bandpass'; filter.frequency.value = 2400; filter.Q.value = 0.35; } else { filter.type = 'lowpass'; filter.frequency.value = kind === 'waves' ? 700 : 420; }
  let last = filter;
  if (kind === 'waves') {
    const swell = ctx.createGain(); swell.gain.value = 0.55;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09; const depth = ctx.createGain(); depth.gain.value = 0.4;
    lfo.connect(depth).connect(swell.gain); lfo.start(); nodes.push(lfo);
    filter.connect(swell); last = swell;
  }
  src.connect(filter); last.connect(out).connect(ctx.destination);
  out.gain.setTargetAtTime(kind === 'rain' ? 0.12 : 0.35, ctx.currentTime, 0.8); src.start();
  playing = { out, nodes };
}
