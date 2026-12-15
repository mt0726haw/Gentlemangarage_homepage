/* =====================================================================
   GENTLEMAN'S GARAGE — generative score (Web Audio API, no audio files)
   Off by default; starts only after the visitor switches it on.
   All music is original and generated live.

   Dramaturgy (follows the hero)
   - Darkness:   room tone, faint record crackle, slow warm chords
   - Headlamps:  the playing chord slowly blooms open over ~4 s with an airy
                 swell and an unhurried bell line; then, on the next downbeat,
                 a pizzicato bass fades in, brushes and ride join two bars later
   - Scrolling back above the headlamps fades the groove out again
   - Vineyard:   chords open up and brighten, the groove becomes lighter
   ===================================================================== */
(() => {
  'use strict';

  const AC = window.AudioContext || window.webkitAudioContext;
  const toggles = [...document.querySelectorAll('[data-sound-toggle]')];
  if (!AC || !toggles.length) { toggles.forEach((t) => { t.hidden = true; }); return; }

  const store = window.GG && window.GG.storage;
  // Phones/tablets: small speakers reproduce little below ~200 Hz, so the mix is lifted.
  const smallSpeaker = window.matchMedia('(pointer: coarse)').matches;
  const LIFT = smallSpeaker ? 2 : 1;

  const TEMPO = 80;                    // bpm, 4/4
  const BEAT = 60 / TEMPO;             // 0.75 s
  const BARS_PER_CHORD = 3;            // one chord every 9 s
  const LIT_ON = 0.31, LIT_OFF = 0.27; // hero progress thresholds (hysteresis)

  // Original progression in D: Dmaj9 – Gmaj7 – Em9 – A7sus (voicings in Hz)
  const CHORDS = [
    { root: 73.42, notes: [146.83, 185.0, 220.0, 277.18, 329.63] },
    { root: 98.0, notes: [196.0, 246.94, 293.66, 369.99, 440.0] },
    { root: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 369.99] },
    { root: 110.0, notes: [196.0, 246.94, 293.66, 329.63, 440.0] }
  ];
  // Bass per bar: [beat, ratio of chord root] — root, fifth, approach note
  const BASS_BAR = [[0, 1], [2, 1.5], [3, 1.335]];

  let unlockEl = null;
  let ctx = null, master = null, verb = null, on = false, built = false, raf = 0;
  let padBus = null, padLP = null, grooveBus = null, bassBus = null, drumBus = null, roomGain = null, crackleGain = null, whiteBuf = null;
  let lit = false, nextBeatTime = 0, beatIndex = 0, lastIgnite = -10;
  let lastY = window.scrollY, lastT = performance.now(), velocity = 0;

  /* ---------- iOS: play through the silent switch ---------- */
  const silentWav = () => {
    const rate = 8000, n = 800;
    const bytes = new Uint8Array(44 + n);
    const dv = new DataView(bytes.buffer);
    const w = (o, str) => [...str].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
    w(36, 'data'); dv.setUint32(40, n, true); bytes.fill(128, 44);
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return 'data:audio/wav;base64,' + btoa(bin);
  };
  const unlockPlayback = () => {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* unsupported */ }
    if (!unlockEl) {
      unlockEl = document.createElement('audio');
      unlockEl.src = silentWav();
      unlockEl.loop = true;
      unlockEl.setAttribute('playsinline', '');
      unlockEl.setAttribute('x-webkit-airplay', 'deny');
    }
    const p = unlockEl.play();
    if (p && p.catch) p.catch(() => {});
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination); src.start(0);
  };

  /* ---------- helpers ---------- */
  const noiseBuffer = (seconds, type) => {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      else if (type === 'crackle') { d[i] = Math.random() < 0.00035 ? (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6) : w * 0.004; }
      else d[i] = w;
    }
    return buf;
  };
  const loopNoise = (type, seconds = 4) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(seconds, type);
    src.loop = true;
    return src;
  };
  const reverb = (seconds = 3.4, decay = 2.4) => {
    const len = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    const c = ctx.createConvolver();
    c.buffer = ir;
    return c;
  };
  const ramp = (param, value, time = 1.5) => {
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + time);
  };
  const env = (g, t, a, peak, hold, rel) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
  };

  /* ---------- graph ---------- */
  const build = () => {
    ctx = new AC();
    whiteBuf = noiseBuffer(2, 'white');
    master = ctx.createGain();
    master.gain.value = 0;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3.5; comp.knee.value = 12;
    const makeup = ctx.createGain(); makeup.gain.value = smallSpeaker ? 2.0 : 1.4;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.002; limiter.release.value = 0.15;
    if (smallSpeaker) {
      // Bass a phone cannot play only eats headroom: cut it before the compressor
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130; hp.Q.value = 0.6;
      master.connect(hp).connect(comp);
    } else {
      master.connect(comp);
    }
    comp.connect(makeup).connect(limiter).connect(ctx.destination);
    window.GG = window.GG || {};
    window.GG.sound = { ctx, output: limiter };

    verb = reverb();
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.55;
    verb.connect(verbGain).connect(master);

    // Room tone
    const room = loopNoise('brown', 6);
    const roomLP = ctx.createBiquadFilter(); roomLP.type = 'lowpass'; roomLP.frequency.value = smallSpeaker ? 900 : 520;
    roomGain = ctx.createGain(); roomGain.gain.value = 0.06;
    room.connect(roomLP).connect(roomGain).connect(master);
    room.start();

    // Record crackle
    const crackle = loopNoise('crackle', 7);
    const crBP = ctx.createBiquadFilter(); crBP.type = 'bandpass'; crBP.frequency.value = 2600; crBP.Q.value = 0.7;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0.18;
    crackle.connect(crBP).connect(crackleGain).connect(master);
    crackle.start();

    // Chords
    padBus = ctx.createGain(); padBus.gain.value = 0.15;
    padLP = ctx.createBiquadFilter(); padLP.type = 'lowpass'; padLP.frequency.value = 1200; padLP.Q.value = 0.4;
    const trem = ctx.createGain();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.1;
    lfo.connect(lfoAmt).connect(trem.gain); lfo.start();
    padBus.connect(padLP).connect(trem);
    trem.connect(master); trem.connect(verb);

    // Groove bus (bass, brushes, ride) — silent until the headlamps light up
    grooveBus = ctx.createGain(); grooveBus.gain.value = 1;
    grooveBus.connect(master);
    bassBus = ctx.createGain(); bassBus.gain.value = 0; bassBus.connect(grooveBus);
    drumBus = ctx.createGain(); drumBus.gain.value = 0; drumBus.connect(grooveBus);
    const gSend = ctx.createGain(); gSend.gain.value = 0.18;
    grooveBus.connect(gSend).connect(verb);

    nextBeatTime = ctx.currentTime + 0.1;
    beatIndex = 0;
    built = true;
  };

  /* ---------- instruments ---------- */
  const playChord = (t, chord, len) => {
    chord.notes.forEach((f, i) => {
      const g = ctx.createGain();
      const peak = 0.16 / (1 + i * 0.25);
      // long overlap with the next chord, so changes never leave a gap
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 3);
      g.gain.setValueAtTime(peak, t + len + 1);
      g.gain.linearRampToValueAtTime(0, t + len + 4.5);
      g.connect(padBus);
      [-4, 4].forEach((cents, k) => {
        const o = ctx.createOscillator();
        o.type = k ? 'triangle' : 'sine';
        o.frequency.value = f * LIFT;
        o.detune.value = cents;
        o.connect(g); o.start(t); o.stop(t + len + 4.7);
      });
    });
  };

  const pluck = (t, f, vel) => {
    // Upright-bass pizzicato: triangle + 2nd partial, filter closing quickly
    const g = ctx.createGain(); env(g, t, 0.015, 0.42 * vel, 0.02, 0.8);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(260 * LIFT, t + 0.35);
    lp.connect(g).connect(bassBus);
    const f0 = f * LIFT;
    [[f0, 'triangle', 1], [f0 * 2, 'sine', 0.35]].forEach(([fr, type, amp]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = fr;
      const a = ctx.createGain(); a.gain.value = amp;
      o.connect(a).connect(lp); o.start(t); o.stop(t + 0.8);
    });
  };

  const noiseHit = (t, { type = 'bandpass', freq = 4000, q = 0.8, attack = 0.005, hold = 0, release = 0.1, level = 0.1 }) => {
    const src = ctx.createBufferSource(); src.buffer = whiteBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, attack, level, hold, release);
    src.connect(f).connect(g).connect(drumBus);
    src.start(t, Math.random() * 1.5); src.stop(t + attack + hold + release + 0.05);
  };

  // The headlamps: a slow bloom on the chord that is playing, with a soft bell line.
  // No hard attack anywhere — everything swells in over several seconds.
  const currentChord = () => CHORDS[Math.floor(Math.floor(beatIndex / 4) / BARS_PER_CHORD) % CHORDS.length];
  const ignite = (t) => {
    const chord = currentChord();

    // 1. airy swell: softly filtered noise, rising over 3.5 s, very quiet
    const src = ctx.createBufferSource(); src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 3.5);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t); sg.gain.exponentialRampToValueAtTime(0.035, t + 3.2); sg.gain.exponentialRampToValueAtTime(0.0001, t + 6);
    src.connect(bp).connect(sg); sg.connect(verb);
    src.start(t); src.stop(t + 6.2);

    // 2. bloom: the current chord an octave up, warm triangles, filter opening slowly
    const bloomLP = ctx.createBiquadFilter(); bloomLP.type = 'lowpass'; bloomLP.Q.value = 0.5;
    bloomLP.frequency.setValueAtTime(500, t); bloomLP.frequency.exponentialRampToValueAtTime(2600, t + 4.5);
    bloomLP.frequency.exponentialRampToValueAtTime(1400, t + 12);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.13, t + 4);
    bg.gain.setValueAtTime(0.13, t + 6);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 14);
    bloomLP.connect(bg); bg.connect(master); bg.connect(verb);
    chord.notes.forEach((f) => {
      [-6, 6].forEach((c) => {
        const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f * 2 * LIFT; o.detune.value = c;
        const a = ctx.createGain(); a.gain.value = 0.05;
        o.connect(a).connect(bloomLP); o.start(t); o.stop(t + 14.2);
      });
    });

    // 3. bell line, unhurried, rising through the chord as the light reaches full
    const bells = chord.notes.slice(1).map((f) => f * 4).concat([chord.notes[0] * 8]);
    bells.forEach((f, i) => {
      const nt = t + 2.2 + i * 0.32;
      const g = ctx.createGain(); env(g, nt, 0.03, 0.045 - i * 0.004, 0, 3.2);
      g.connect(master); g.connect(verb);
      [[1, 1], [2.76, 0.25], [5.4, 0.06]].forEach(([r, amp]) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
        const a = ctx.createGain(); a.gain.value = amp;
        o.connect(a).connect(g); o.start(nt); o.stop(nt + 3.4);
      });
    });
    return t;
  };

  // Next downbeat at or after time t (so the groove never starts mid-bar)
  const nextDownbeat = (t) => {
    let time = nextBeatTime, idx = beatIndex;
    while (idx % 4 !== 0 || time < t) { time += BEAT; idx++; }
    return time;
  };

  const grooveIn = (from) => {
    const bassStart = nextDownbeat(from + 2.5);
    const drumStart = bassStart + 4 * BEAT * 2;   // brushes join two bars later
    [[bassBus, bassStart, 7], [drumBus, drumStart, 9]].forEach(([bus, start, len]) => {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(bus.gain.value, start);
      bus.gain.linearRampToValueAtTime(1, start + len);
    });
  };
  const grooveOut = () => {
    ramp(drumBus.gain, 0, 3);
    ramp(bassBus.gain, 0, 5);
  };

  /* ---------- scheduler (look-ahead) ---------- */
  const schedule = () => {
    const ahead = ctx.currentTime + 0.25;
    while (nextBeatTime < ahead) {
      const beatInBar = beatIndex % 4;
      const bar = Math.floor(beatIndex / 4);
      const chord = CHORDS[Math.floor(bar / BARS_PER_CHORD) % CHORDS.length];
      if (beatInBar === 0 && bar % BARS_PER_CHORD === 0) playChord(nextBeatTime, chord, BARS_PER_CHORD * 4 * BEAT);

      // Groove notes are always scheduled; the groove bus decides whether they are heard.
      BASS_BAR.forEach(([b, ratio]) => {
        if (b === beatInBar) pluck(nextBeatTime, chord.root * ratio, b === 0 ? 1 : 0.8);
      });
      const swing = BEAT * 0.62;
      if (beatInBar === 1 || beatInBar === 3) {
        noiseHit(nextBeatTime, { freq: 3000, q: 0.5, attack: 0.05, hold: 0.05, release: 0.28, level: 0.055 });
        noiseHit(nextBeatTime + swing, { type: 'highpass', freq: 7000, attack: 0.004, release: 0.1, level: 0.028 });
      }
      noiseHit(nextBeatTime, { type: 'highpass', freq: 7500, attack: 0.004, release: 0.18, level: beatInBar % 2 ? 0.036 : 0.026 });

      nextBeatTime += BEAT;
      beatIndex++;
    }
  };

  /* ---------- scroll → dramaturgy ---------- */
  const heroProgress = () => {
    const hero = document.querySelector('.hero');
    if (!hero) return 1;
    if (hero.getBoundingClientRect().bottom < 0) return 1;
    if (window.GG && typeof window.GG.heroProgress === 'number') return window.GG.heroProgress;
    const r = hero.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)));
  };
  const sectionVisible = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const vis = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
    return Math.max(0, vis) / window.innerHeight;
  };

  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!on || !built || ctx.state !== 'running') return;
    schedule();

    const now = performance.now();
    const y = window.scrollY;
    const dt = Math.max(16, now - lastT);
    velocity += (Math.abs(y - lastY) / dt - velocity) * 0.08;
    lastY = y; lastT = now;

    const hp = heroProgress();
    const t = ctx.currentTime;
    if (!lit && hp >= LIT_ON) {
      lit = true;
      // the musical moment — not repeated if it has just played
      if (t - lastIgnite > 10) ignite(t + 0.05);
      lastIgnite = t;
      grooveIn(t);
    } else if (lit && hp < LIT_OFF) {
      lit = false;
      grooveOut();
    }

    const vineyard = sectionVisible('.experiences');
    grooveBus.gain.setTargetAtTime(1 - vineyard * 0.45, t, 2);
    padLP.frequency.setTargetAtTime((smallSpeaker ? 1700 : 1100) + vineyard * 1500 + Math.min(400, velocity * 200), t, 1.5);
    padBus.gain.setTargetAtTime(0.15 + vineyard * 0.05, t, 2);
    roomGain.gain.setTargetAtTime(0.06 * (1 - vineyard * 0.7) * (lit ? 0.6 : 1), t, 3);
    crackleGain.gain.setTargetAtTime(lit ? 0.12 : 0.18, t, 3);
  };

  /* ---------- on / off ---------- */
  const render = () => toggles.forEach((b) => {
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('is-on', on);
    const l = b.querySelector('[data-sound-label]');
    if (l) l.textContent = on ? (b.dataset.labelOn || 'Sound on') : (b.dataset.labelOff || 'Sound off');
  });

  const setOn = async (value) => {
    on = value;
    if (on) {
      if (!built) build();
      // iOS: must happen synchronously inside the tap, before any await
      unlockPlayback();
      const resumed = ctx.state !== 'running' ? ctx.resume() : Promise.resolve();
      ramp(master.gain, 1, 1.6);
      if (!raf) tick();
      try { await resumed; } catch (e) { /* handled below */ }
      if (ctx.state !== 'running') {
        on = false;
        toggles.forEach((b) => { const l = b.querySelector('[data-sound-label]'); if (l) l.textContent = 'Tap again for sound'; });
        return;
      }
      nextBeatTime = Math.max(nextBeatTime, ctx.currentTime + 0.1);
    } else if (built) {
      ramp(master.gain, 0, 0.8);
      if (unlockEl) unlockEl.pause();
      setTimeout(() => { if (!on && ctx.state === 'running') ctx.suspend(); }, 900);
    }
    if (store) store.set('gg_sound', on ? 'on' : 'off');
    render();
  };

  toggles.forEach((b) => b.addEventListener('click', () => setOn(!on)));
  document.addEventListener('touchend', () => {
    if (on && built && ctx.state !== 'running') { unlockPlayback(); ctx.resume(); }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!built) return;
    if (document.hidden) { ctx.suspend(); if (unlockEl) unlockEl.pause(); }
    else if (on) {
      ctx.resume().then(() => { nextBeatTime = ctx.currentTime + 0.1; });
      if (unlockEl) unlockEl.play().catch(() => {});
    }
  });

  render();
})();
