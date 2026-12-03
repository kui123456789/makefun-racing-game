// Synthesised sound, no audio files: a WebAudio engine hum whose pitch follows the player's
// speed, a filtered-noise skid while drifting, a thump on a shunt and a little arpeggio at the
// finish. Everything starts on the first user gesture; if audio is unavailable the game plays
// silently and nothing throws.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return;
      ctx = new AudioContext();
      // Engine: two detuned sawtooths through a low-pass, quiet under the game.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 90;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped white noise through a band-pass, silent until a drift.
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1400;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
    } catch {
      ctx = null;
    }
  }

  /** A short blip at a frequency, for UI clicks and countdown beeps. */
  function blip(freq, seconds, volume) {
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + seconds);
    } catch {
      // A blip is decoration; never let it break the frame.
    }
  }

  return {
    /** Call from any user gesture (key, click) so the context is allowed to start. */
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** Continuous engine + skid, called every frame with the player's state. */
    update(speed, topSpeed, drifting, racing) {
      if (!ctx || !engineGain) return;
      const ratio = Math.max(0, Math.min(1, speed / topSpeed));
      engineOsc.frequency.value = 55 + ratio * 165;
      engineGain.gain.value = racing ? 0.02 + ratio * 0.05 : 0;
      if (skidGain) skidGain.gain.value = drifting && racing ? 0.09 : 0;
    },
    beep(freq) {
      blip(freq, 0.18, 0.12);
    },
    go() {
      blip(880, 0.4, 0.16);
    },
    thump() {
      if (!ctx) return;
      try {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.15);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.2);
      } catch {
        // Decoration only.
      }
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((freq, i) => {
        window.setTimeout(() => blip(freq, 0.35, 0.14), i * 130);
      });
    },
  };
}
