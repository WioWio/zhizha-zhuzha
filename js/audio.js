window.ZHAudio = (function () {
  let ctx = null;
  let master = null;
  let muted = false;
  let warmed = false;

  function ensure() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
    }
    if (!warmed) {
      warmed = true;
      const ready = ctx.state === "suspended" ? ctx.resume() : Promise.resolve();
      ready.then(() => {
        loadPage();
        loadPour();
      });
    } else if (ctx.state === "suspended") {
      ctx.resume();
    }
    return ctx;
  }

  function dropNodes(source, nodes) {
    source.onended = () => {
      nodes.forEach((node) => {
        try { node.disconnect(); } catch (error) { /* already gone */ }
      });
    };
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
    dropNodes(osc, [osc, gain]);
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
    dropNodes(fundamental, [fundamental, overtone, gain, overtoneGain]);
  }

  let pourBuffer = null;
  let pourLoading = null;
  let pourSource = null;
  let pourGain = null;
  let pourUntil = 0;
  let pourToken = 0;
  let pageBuffer = null;
  let pageLoading = null;
  let fwBus = null;
  let fwChord = 0;
  let noiseBuffer = null;

  function loadDecoded(url) {
    const audio = ctx;
    if (!audio) return Promise.resolve(null);
    return fetch(url)
      .then((response) => response.arrayBuffer())
      .then((bytes) => audio.decodeAudioData(bytes.slice(0)))
      .catch(() => null);
  }

  function loadPage() {
    if (pageBuffer) return Promise.resolve(pageBuffer);
    if (pageLoading) return pageLoading;
    pageLoading = loadDecoded("sounds/page.mp3").then((decoded) => {
      pageBuffer = decoded;
      return decoded;
    });
    return pageLoading;
  }

  function loadPour() {
    if (pourBuffer) return Promise.resolve(pourBuffer);
    if (pourLoading) return pourLoading;
    pourLoading = loadDecoded("sounds/pour.mp3").then((decoded) => {
      pourBuffer = decoded;
      return decoded;
    });
    return pourLoading;
  }

  function releasePour() {
    if (!pourSource) return;
    const source = pourSource;
    const gain = pourGain;
    pourSource = null;
    pourGain = null;
    pourUntil = 0;
    try { source.stop(); } catch (error) { /* already stopped */ }
    try { source.disconnect(); } catch (error) { /* already gone */ }
    try { gain.disconnect(); } catch (error) { /* already gone */ }
  }

  function pour(units, durationMs) {
    if (muted) return;
    const audio = ensure();
    if (!audio) return;
    const play = () => {
      if (!pourBuffer || muted || !ctx) return;
      const now = ctx.currentTime;
      const loud = Math.min(0.42, 0.28 + units * 0.03);
      const dur = Math.max(0.4, (durationMs || 600) / 1000);
      if (!pourSource) {
        pourGain = ctx.createGain();
        pourGain.gain.setValueAtTime(0.0001, now);
        pourGain.connect(master);
        pourSource = ctx.createBufferSource();
        pourSource.buffer = pourBuffer;
        pourSource.loop = true;
        pourSource.connect(pourGain);
        pourSource.start(now);
      }
      pourUntil = Math.max(pourUntil, now + dur);
      const token = ++pourToken;
      const gain = pourGain;
      const end = pourUntil;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
      gain.gain.exponentialRampToValueAtTime(loud, now + 0.05);
      gain.gain.setValueAtTime(loud, Math.max(now + 0.06, end - 0.1));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      window.setTimeout(() => {
        if (token !== pourToken || !ctx) return;
        if (ctx.currentTime + 0.03 < pourUntil) return;
        releasePour();
      }, Math.max(0, (end - now) * 1000) + 40);
    };
    if (pourBuffer) play();
    else loadPour().then(play);
  }

  function chime(notes, step, peak, dur) {
    if (muted) return;
    const audio = ensure();
    if (!audio) return;
    notes.forEach((freq, index) => {
      bell(audio.currentTime + index * step, freq, peak, dur);
    });
  }

  function crackle(audio) {
    if (noiseBuffer && noiseBuffer.sampleRate === audio.sampleRate) return noiseBuffer;
    const length = Math.floor(audio.sampleRate * 0.16);
    noiseBuffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    return noiseBuffer;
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
    fireworks() {
      if (muted) return;
      const audio = ensure();
      if (!audio) return;
      if (!fwBus) {
        fwBus = audio.createGain();
        fwBus.gain.value = 0.9;
        fwBus.connect(master);
      }
      const time = audio.currentTime + 0.02;
      const chords = [
        [523.25, 659.25, 783.99, 1046.5],
        [587.33, 739.99, 880, 1174.66],
        [392, 493.88, 587.33, 783.99],
        [440, 554.37, 659.25, 880],
      ];
      const chord = chords[fwChord % chords.length];
      fwChord += 1;

      const boom = audio.createOscillator();
      const boomGain = audio.createGain();
      boom.type = "sine";
      boom.frequency.setValueAtTime(170, time);
      boom.frequency.exponentialRampToValueAtTime(46, time + 0.32);
      boomGain.gain.setValueAtTime(0.0001, time);
      boomGain.gain.exponentialRampToValueAtTime(0.22, time + 0.012);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.36);
      boom.connect(boomGain).connect(fwBus);
      boom.start(time);
      boom.stop(time + 0.38);
      dropNodes(boom, [boom, boomGain]);

      const crack = audio.createBufferSource();
      crack.buffer = crackle(audio);
      const crackFilter = audio.createBiquadFilter();
      crackFilter.type = "highpass";
      crackFilter.frequency.value = 1400;
      const crackGain = audio.createGain();
      crackGain.gain.setValueAtTime(0.2, time + 0.08);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
      crack.connect(crackFilter).connect(crackGain).connect(fwBus);
      crack.start(time + 0.08);
      crack.stop(time + 0.26);
      dropNodes(crack, [crack, crackFilter, crackGain]);

      chord.forEach((freq, index) => {
        const start = time + 0.1 + index * 0.05;
        const osc = audio.createOscillator();
        const shine = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = "triangle";
        shine.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        shine.frequency.setValueAtTime(freq * 2, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(index === chord.length - 1 ? 0.12 : 0.08, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
        const shineGain = audio.createGain();
        shineGain.gain.value = 0.35;
        osc.connect(gain);
        shine.connect(shineGain).connect(gain);
        gain.connect(fwBus);
        osc.start(start);
        shine.start(start);
        osc.stop(start + 0.74);
        shine.stop(start + 0.74);
        dropNodes(osc, [osc, shine, gain, shineGain]);
      });

      for (let i = 0; i < 4; i += 1) {
        const start = time + 0.18 + Math.random() * 0.42;
        const freq = chord[i % chord.length] * (i > 2 ? 2 : 1);
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.055, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
        osc.connect(gain).connect(fwBus);
        osc.start(start);
        osc.stop(start + 0.38);
        dropNodes(osc, [osc, gain]);
      }
    },
    stopFireworks() {
      if (!fwBus || !ctx) return;
      const now = ctx.currentTime;
      const bus = fwBus;
      fwBus = null;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(bus.gain.value, 0.0001), now);
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      window.setTimeout(() => {
        try { bus.disconnect(); } catch (error) { /* already gone */ }
      }, 90);
    },
    tap() {
      if (muted) return;
      const audio = ensure();
      if (!audio) return;
      beep(audio.currentTime, 690, 0.06, "sine", 0.07);
    },
    pop() {
      if (muted) return;
      const audio = ensure();
      if (!audio) return;
      const play = (buffer) => {
        if (!buffer || muted) return;
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 0.92;
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 2400;
        const gain = audio.createGain();
        gain.gain.value = 0.34;
        source.connect(filter).connect(gain).connect(master);
        source.start();
        dropNodes(source, [source, filter, gain]);
      };
      if (pageBuffer) play(pageBuffer);
      else loadPage().then(play);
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
      if (muted) releasePour();
      if (muted && fwBus && ctx) {
        const now = ctx.currentTime;
        const bus = fwBus;
        fwBus = null;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(0.0001, now);
        try { bus.disconnect(); } catch (error) { /* already gone */ }
      }
    },
  };
})();
