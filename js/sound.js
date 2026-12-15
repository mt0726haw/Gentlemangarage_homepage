/* =====================================================================
   GENTLEMAN'S GARAGE — generative lounge jazz (Web Audio API, no files)
   Off by default; starts only after the visitor switches it on.
   All music is original and generated live. Quiet and cool by design:
   no noise, no bells, no sustained drones.

   Dramaturgy (follows the hero)
   - Darkness:   a soft, sparse piano — one mellow chord every two bars
   - Headlamps:  nothing "hits". The piano keeps playing; underneath, a
                 round upright bass fades in over several seconds; four bars
                 later a breathy, low saxophone starts short phrases
   - Scrolling back above the headlamps lets bass and sax fade away again
   - Vineyard:   the band gets lighter and airier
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

  const VOLUME = 0.5;                  // overall level — change this one number to taste
  const TEMPO = 76;                    // bpm, 4/4, laid back and swung
  const BEAT = 60 / TEMPO;
  const SWING = BEAT * 0.66;
  const BARS_PER_CHORD = 2;
  const LIT_ON = 0.31, LIT_OFF = 0.27; // hero progress thresholds (hysteresis)

  // Original ii – V – I – VI cycle in D, rootless piano voicings (Hz),
  // a soft two-feel bass line (root on 1, fifth or approach on 3) and the
  // notes the saxophone may choose from (mid register, nothing bright).
  const CHORDS = [
    { name: 'Em9', piano: [196.0, 246.94, 293.66, 369.99], bass: [82.41, 123.47, 82.41, 103.83],
      sax: [293.66, 329.63, 369.99, 392.0, 440.0, 493.88] },
    { name: 'A13', piano: [196.0, 277.18, 369.99, 493.88], bass: [110.0, 164.81, 110.0, 77.78],
      sax: [277.18, 329.63, 369.99, 392.0, 440.0, 493.88] },
    { name: 'Dmaj9', piano: [185.0, 220.0, 277.18, 329.63], bass: [73.42, 110.0, 73.42, 65.41],
      sax: [293.66, 329.63, 369.99, 440.0, 493.88, 554.37] },
    { name: 'B7b9', piano: [220.0, 311.13, 369.99, 392.0], bass: [61.74, 92.5, 61.74, 87.31],
      sax: [311.13, 369.99, 392.0, 440.0, 493.88] }
  ];

  let unlockEl = null;
  let ctx = null, master = null, verb = null, on = false, built = false, raf = 0;
  let pianoBus = null, bassBus = null, saxBus = null, bandBus = null;
  let lit = false, nextBeatTime = 0, beatIndex = 0, phraseUntil = 0;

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
  const reverb = (seconds = 2.8, decay = 2.6) => {
    const len = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      // Dark, smooth tail: low-passed impulse so the reverb never hisses
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += 0.12 * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * 2.6 * Math.pow(1 - i / len, decay);
      }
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
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------- graph ---------- */
  const build = () => {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;

    // Gentle glue, then a soft ceiling — nothing pumps
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 1.8; comp.knee.value = 20;
    comp.attack.value = 0.03; comp.release.value = 0.4;
    // Warm overall tone: no brightness above ~4.5 kHz
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4500; tone.Q.value = 0.5;
    const makeup = ctx.createGain(); makeup.gain.value = (smallSpeaker ? 1.5 : 1.0) * VOLUME;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.003; limiter.release.value = 0.2;
    if (smallSpeaker) {
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130; hp.Q.value = 0.6;
      master.connect(hp).connect(comp);
    } else {
      master.connect(comp);
    }
    comp.connect(tone).connect(makeup).connect(limiter).connect(ctx.destination);
    window.GG = window.GG || {};
    window.GG.sound = { ctx, output: limiter };

    verb = reverb();
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.5;
    verb.connect(verbGain).connect(master);

    pianoBus = ctx.createGain(); pianoBus.gain.value = 1;
    pianoBus.connect(master);
    const pSend = ctx.createGain(); pSend.gain.value = 0.5; pianoBus.connect(pSend).connect(verb);

    bandBus = ctx.createGain(); bandBus.gain.value = 1; bandBus.connect(master);
    bassBus = ctx.createGain(); bassBus.gain.value = 0; bassBus.connect(bandBus);
    saxBus = ctx.createGain(); saxBus.gain.value = 0; saxBus.connect(bandBus);
    const sSend = ctx.createGain(); sSend.gain.value = 0.45; saxBus.connect(sSend).connect(verb);

    nextBeatTime = ctx.currentTime + 0.1;
    beatIndex = 0;
    built = true;
  };

  /* ---------- instruments ---------- */

  // Mellow electric piano: two-operator FM with a low index — round, no bell
  const piano = (t, f, vel, len = 2.4) => {
    const out = ctx.createGain(); env(out, t, 0.025, 0.045 * vel, 0, len);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.Q.value = 0.3;
    out.connect(lp).connect(pianoBus);
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f;
    const idx = ctx.createGain();
    idx.gain.setValueAtTime(f * 0.45, t); idx.gain.exponentialRampToValueAtTime(f * 0.02, t + 0.6);
    mod.connect(idx).connect(car.frequency);
    car.connect(out);
    car.start(t); mod.start(t); car.stop(t + len + 0.1); mod.stop(t + len + 0.1);
  };
  const pianoChord = (t, notes, vel, len) => {
    notes.forEach((f, i) => piano(t + i * rnd(0.012, 0.03), f * LIFT, vel * (1 - i * 0.08), len));
  };

  // Upright bass: round, short sustain (no drone), soft attack
  const bass = (t, f, vel) => {
    const g = ctx.createGain(); env(g, t, 0.03, 0.2 * vel, 0.2, 1.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(240 * LIFT, t + 0.3);
    lp.connect(g).connect(bassBus);
    const f0 = f * LIFT;
    [[f0, 'sine', 1], [f0 * 2, 'sine', 0.22]].forEach(([fr, type, amp]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = fr;
      const a = ctx.createGain(); a.gain.value = amp;
      o.connect(a).connect(lp); o.start(t); o.stop(t + 1.6);
    });
  };

  // Saxophone: one legato voice per phrase. Sawtooth through two soft formants
  // and a gentle low-pass, slow breathy attack, delayed vibrato, small glides.
  const saxPhrase = (t, notes) => {
    const voice = ctx.createOscillator(); voice.type = 'sawtooth';
    const vib = ctx.createOscillator(); vib.frequency.value = 4.8;
    const vibDepth = ctx.createGain(); vibDepth.gain.value = 0;
    vib.connect(vibDepth).connect(voice.detune);

    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 520; f1.Q.value = 1.4;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1350; f2.Q.value = 2;
    const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 1500; body.Q.value = 0.4;
    const g1 = ctx.createGain(); g1.gain.value = 0.9;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    const g3 = ctx.createGain(); g3.gain.value = 0.25;
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    voice.connect(f1).connect(g1).connect(amp);
    voice.connect(f2).connect(g2).connect(amp);
    voice.connect(body).connect(g3).connect(amp);
    amp.connect(saxBus);

    let time = t;
    notes.forEach(([f, dur], i) => {
      const fr = f * (smallSpeaker ? 1 : 1);
      if (i === 0) voice.frequency.setValueAtTime(fr, time);
      else voice.frequency.setTargetAtTime(fr, time, 0.035); // small glide between notes
      // each note swells in softly and breathes out a little before the next
      amp.gain.setTargetAtTime(0.05 * rnd(0.85, 1), time, 0.06);
      amp.gain.setTargetAtTime(0.02, time + dur * 0.7, 0.08);
      // vibrato only on longer notes, after they settle
      vibDepth.gain.setTargetAtTime(dur > BEAT ? 14 : 0, time + Math.min(0.35, dur * 0.5), 0.15);
      time += dur;
    });
    amp.gain.setTargetAtTime(0.0001, time, 0.18);
    vibDepth.gain.setTargetAtTime(0, time, 0.1);
    voice.start(t); vib.start(t);
    voice.stop(time + 1.2); vib.stop(time + 1.2);
    return time;
  };

  // A short, relaxed phrase: 3–6 notes, mostly stepwise, long last note
  const makePhrase = (chord) => {
    const sc = chord.sax;
    let i = Math.floor(rnd(1, sc.length - 1));
    const n = 3 + Math.floor(Math.random() * 4);
    const out = [];
    for (let k = 0; k < n; k++) {
      const last = k === n - 1;
      const dur = last ? BEAT * rnd(1.5, 2.5) : (k % 2 === 0 ? SWING : BEAT - SWING) * (Math.random() < 0.3 ? 2 : 1);
      out.push([sc[i], dur]);
      const step = Math.random() < 0.7 ? 1 : 2;
      i = Math.max(0, Math.min(sc.length - 1, i + (Math.random() < 0.55 ? -step : step)));
    }
    return out;
  };

  /* ---------- band in / out (smooth, no accents) ---------- */
  const nextDownbeat = (t) => {
    let time = nextBeatTime, idx = beatIndex;
    while (idx % 4 !== 0 || time < t) { time += BEAT; idx++; }
    return time;
  };
  const bandIn = (from) => {
    const bassStart = nextDownbeat(from + 0.5);
    const now = ctx.currentTime;
    bassBus.gain.cancelScheduledValues(now);
    bassBus.gain.setValueAtTime(bassBus.gain.value, now);
    bassBus.gain.linearRampToValueAtTime(bassBus.gain.value, bassStart);
    bassBus.gain.linearRampToValueAtTime(1, bassStart + 8);
    saxBus.gain.cancelScheduledValues(now);
    saxBus.gain.setValueAtTime(saxBus.gain.value, now);
    saxBus.gain.linearRampToValueAtTime(1, bassStart + 6);
    phraseUntil = Math.max(phraseUntil, bassStart + BEAT * 16); // sax enters four bars later
  };
  const bandOut = () => {
    ramp(saxBus.gain, 0, 4);
    ramp(bassBus.gain, 0, 6);
  };

  /* ---------- scheduler (look-ahead) ---------- */
  const schedule = () => {
    const ahead = ctx.currentTime + 0.3;
    while (nextBeatTime < ahead) {
      const t = nextBeatTime;
      const beatInBar = beatIndex % 4;
      const bar = Math.floor(beatIndex / 4);
      const chord = CHORDS[Math.floor(bar / BARS_PER_CHORD) % CHORDS.length];
      const barInChord = bar % BARS_PER_CHORD;

      // Piano — always, and never silent: a chord each bar, a soft answering note
      // on beat 3, so the sound flows continuously from bar to bar.
      if (beatInBar === 0) {
        if (barInChord === 0) pianoChord(t, chord.piano, lit ? 0.8 : 0.95, BEAT * 7);
        else pianoChord(t + rnd(0, 0.04), chord.piano.slice(1), lit ? 0.5 : 0.6, BEAT * 6);
      }
      if (beatInBar === 2) {
        const n = chord.piano[Math.floor(rnd(1, chord.piano.length))];
        piano(t + (Math.random() < 0.5 ? 0 : SWING), n * 2 * LIFT, 0.35, BEAT * 3);
      }
      if (lit && beatInBar === 1 && barInChord === 1 && Math.random() < 0.6) {
        pianoChord(t + SWING, chord.piano.slice(1), 0.45, BEAT * 1.5);
      }

      // Bass — always scheduled (two-feel: beats 1 and 3); the bus decides if it is heard
      if (beatInBar === 0 || beatInBar === 2) {
        bass(t, chord.bass[barInChord * 2 + beatInBar / 2], beatInBar === 0 ? 1 : 0.8);
      }

      // Saxophone — only with the band, now and then, with plenty of space
      if (lit && beatInBar === 0 && t >= phraseUntil && Math.random() < 0.5) {
        const start = t + BEAT * (Math.random() < 0.5 ? 1 : 0.66);
        phraseUntil = saxPhrase(start, makePhrase(chord)) + BEAT * 4;
      }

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

    const hp = heroProgress();
    const t = ctx.currentTime;
    if (!lit && hp >= LIT_ON) { lit = true; bandIn(t); }
    else if (lit && hp < LIT_OFF) { lit = false; bandOut(); }

    const vineyard = sectionVisible('.experiences');
    bandBus.gain.setTargetAtTime(1 - vineyard * 0.4, t, 3);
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
      ramp(master.gain, 1, 3);
      if (!raf) tick();
      try { await resumed; } catch (e) { /* handled below */ }
      if (ctx.state !== 'running') {
        on = false;
        toggles.forEach((b) => { const l = b.querySelector('[data-sound-label]'); if (l) l.textContent = 'Tap again for sound'; });
        return;
      }
      nextBeatTime = Math.max(nextBeatTime, ctx.currentTime + 0.1);
    } else if (built) {
      ramp(master.gain, 0, 1.2);
      if (unlockEl) unlockEl.pause();
      setTimeout(() => { if (!on && ctx.state === 'running') ctx.suspend(); }, 1300);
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
