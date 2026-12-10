window.ZHAudio = (function () {
  let ctx = null;
  let master = null;
  let muted = false;
  let pourReady = false;

  function ensure() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
    }
    if (!pourReady) {
      pourReady = true;
      const warm = new Audio("sounds/pour.mp3");
      warm.preload = "auto";
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function beep(time, freq, dur, type, peak, slideTo, attack) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), time + dur);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak, time + (attack || 0.012));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(gain).connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  function bell(time, freq, peak, dur) {
    const fundamental = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    fundamental.type = "sine";
    overtone.type = "sine";
    fundamental.frequency.setValueAtTime(freq, time);
    overtone.frequency.setValueAtTime(freq * 2.37, time);
    const gain = ctx.createGain();
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.18;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    fundamental.connect(gain);
    overtone.connect(overtoneGain).connect(gain);
    gain.connect(master);
    fundamental.start(time);
    overtone.start(time);
    fundamental.stop(time + dur + 0.02);
    overtone.stop(time + dur + 0.02);
  }

  let pourClip = null;
  let pourTimer = 0;

  function pour(units, durationMs) {
    if (muted) return;
    ensure();
    if (pourClip) {
      pourClip.pause();
      window.clearInterval(pourTimer);
    }
    const clip = new Audio("sounds/pour.mp3");
    clip.loop = true;
    clip.volume = 0;
    pourClip = clip;
    const loud = Math.min(0.48, 0.36 + units * 0.03);
    const dur = Math.max(0.4, (durationMs || 600) / 1000);
    const started = performance.now();
    clip.play().catch(() => {});
    pourTimer = window.setInterval(() => {
      const t = (performance.now() - started) / 1000;
      if (t >= dur) {
        clip.pause();
        window.clearInterval(pourTimer);
        if (pourClip === clip) pourClip = null;
        return;
      }
      let level = loud;
      if (t < 0.05) level = loud * (t / 0.05);
      else if (t > dur - 0.1) level = loud * Math.max(0, (dur - t) / 0.1);
      clip.volume = level;
    }, 30);
  }

  function chime(notes, step, peak, dur) {
    if (muted) return;
    const audio = ensure();
    if (!audio) return;
    notes.forEach((freq, index) => {
      bell(audio.currentTime + index * step, freq, peak, dur);
    });
  }

  return {
    unlock: ensure,
    pour,
    complete() {
      chime([523.25, 659.25, 783.99, 1046.5], 0.07, 0.2, 0.62);
    },
    reveal() {
      chime([523.25, 659.25, 783.99, 987.77, 1174.66], 0.1, 0.16, 0.78);
    },
    finale() {
      chime([392, 523.25, 659.25, 783.99, 1046.5, 1318.51], 0.13, 0.17, 0.95);
    },
    tap() {
      if (muted) return;
      const audio = ensure();
      if (!audio) return;
      beep(audio.currentTime, 690, 0.06, "sine", 0.07);
    },
    nope() {
      if (muted) return;
      const audio = ensure();
      if (!audio) return;
      beep(audio.currentTime, 196, 0.13, "triangle", 0.06);
      beep(audio.currentTime + 0.08, 155, 0.16, "triangle", 0.05);
    },
    setMuted(value) {
      muted = Boolean(value);
      if (muted && pourClip) {
        pourClip.pause();
        window.clearInterval(pourTimer);
        pourClip = null;
      }
    },
  };
})();
