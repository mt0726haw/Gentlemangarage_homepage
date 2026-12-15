/* =====================================================================
   GENTLEMAN'S GARAGE — generative soundscape (Web Audio API, no files)
   Off by default; starts only after the visitor switches it on.

   Layers
   - Room tone: warm, filtered noise of a quiet garage
   - Pad: slow, jazz-tinged chords (original, generated live) through a soft reverb
   - Record crackle: faint, irregular, like a gramophone in the next room
   - Engine: a four-cylinder idle that wakes when the headlamps light up and
     revs gently with scroll speed
   ===================================================================== */
(() => {
  'use strict';

  const AC = window.AudioContext || window.webkitAudioContext;
  const toggles = [...document.querySelectorAll('[data-sound-toggle]')];
  if (!AC || !toggles.length) { toggles.forEach((t) => { t.hidden = true; }); return; }

  const store = window.GG && window.GG.storage;
  // Phones/tablets: small speakers reproduce little below ~200 Hz, so the mix is lifted.
  const smallSpeaker = window.matchMedia('(pointer: coarse)').matches;
  const LIFT = smallSpeaker ? 2 : 1;          // pad transposition factor
  let unlockEl = null;
  let ctx = null, master = null, on = false, built = false;
  let engine = null, pad = null, roomGain = null, crackleGain = null;
  let lastY = window.scrollY, lastT = performance.now(), velocity = 0, raf = 0;

  /* ---------- iOS: play through the silent switch ----------
     Web Audio uses the "ambient" audio session on iOS and is muted by the
     ring/silent switch. Declaring a playback session (Safari 17+) or playing a
     silent <audio> element during the tap moves the page to "playback". */
  const silentWav = () => {
    const rate = 8000, n = 800; // 0.1 s of silence, 8-bit mono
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
      unlockEl.preload = 'auto';
    }
    const p = unlockEl.play();
    if (p && p.catch) p.catch(() => {});
    // Classic Web Audio unlock: a one-sample buffer started inside the gesture
    const b = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start(0);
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
  const reverb = (seconds = 3.2, decay = 2.6) => {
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

  /* ---------- build the graph once ---------- */
  const build = () => {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3.5; comp.knee.value = 12;
    const makeup = ctx.createGain(); makeup.gain.value = smallSpeaker ? 2.0 : 1.4;
    if (smallSpeaker) {
      // Bass a phone cannot play only eats headroom: cut it before the compressor
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140; hp.Q.value = 0.6;
      master.connect(hp).connect(comp);
    } else {
      master.connect(comp);
    }
    // Brick-wall-style limiter so loud phone settings never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.002; limiter.release.value = 0.15;
    comp.connect(makeup).connect(limiter).connect(ctx.destination);
    window.GG = window.GG || {};
    window.GG.sound = { ctx, output: limiter };

    const verb = reverb();
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.5;
    verb.connect(verbGain).connect(master);

    // Room tone
    const room = loopNoise('brown', 6);
    const roomLP = ctx.createBiquadFilter(); roomLP.type = 'lowpass'; roomLP.frequency.value = smallSpeaker ? 900 : 520;
    roomGain = ctx.createGain(); roomGain.gain.value = 0.06;
    room.connect(roomLP).connect(roomGain).connect(master);
    room.start();

    // Record crackle
    const crackle = loopNoise('crackle', 7);
    const crHP = ctx.createBiquadFilter(); crHP.type = 'bandpass'; crHP.frequency.value = 2600; crHP.Q.value = 0.7;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0.18;
    crackle.connect(crHP).connect(crackleGain).connect(master);
    crackle.start();

    // Pad — warm chords, slowly crossfaded
    pad = buildPad(verb);

    // Engine idle
    engine = buildEngine(verb);

    built = true;
  };

  const buildPad = (verb) => {
    const out = ctx.createGain(); out.gain.value = 0.16;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.4;
    const trem = ctx.createGain(); trem.gain.value = 1;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.12;
    lfo.connect(lfoAmt).connect(trem.gain); lfo.start();
    out.connect(lp).connect(trem);
    trem.connect(master);
    trem.connect(verb);

    // Original progression (D major colours): Dmaj9 – Gmaj7 – Em9 – A7sus
    const chords = [
      [146.83, 185.0, 220.0, 277.18, 329.63],
      [98.0, 246.94, 293.66, 369.99, 440.0],
      [164.81, 196.0, 246.94, 293.66, 369.99],
      [110.0, 196.0, 246.94, 293.66, 329.63]
    ];
    let step = 0;
    const playChord = () => {
      const now = ctx.currentTime;
      const len = 9;
      chords[step % chords.length].forEach((f, i) => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.16 / (1 + i * 0.25), now + 3.2);
        g.gain.setValueAtTime(0.16 / (1 + i * 0.25), now + len - 1);
        g.gain.linearRampToValueAtTime(0, now + len + 3);
        g.connect(out);
        [-4, 4].forEach((cents, k) => {
          const o = ctx.createOscillator();
          o.type = k ? 'triangle' : 'sine';
          o.frequency.value = f * LIFT;
          o.detune.value = cents;
          o.connect(g);
          o.start(now);
          o.stop(now + len + 3.2);
        });
      });
      step++;
    };
    playChord();
    const timer = setInterval(() => { if (on && ctx.state === 'running') playChord(); }, 9000);
    return { out, lp, timer };
  };

  const buildEngine = (verb) => {
    // Firing pulses of a four-cylinder: rpm / 60 * 2 per second
    const out = ctx.createGain(); out.gain.value = 0;
    const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 260; body.Q.value = 2.5;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;

    const carrier = ctx.createOscillator(); carrier.type = 'sawtooth';
    const sub = ctx.createOscillator(); sub.type = 'triangle';
    const rumble = loopNoise('brown', 3);

    const amp = ctx.createGain(); amp.gain.value = 0.0;
    const pulse = ctx.createOscillator(); pulse.type = 'square';
    const pulseDepth = ctx.createGain(); pulseDepth.gain.value = 0.5;
    const pulseBias = ctx.createConstantSource ? ctx.createConstantSource() : null;
    pulse.connect(pulseDepth).connect(amp.gain);
    if (pulseBias) { pulseBias.offset.value = 0.55; pulseBias.connect(amp.gain); pulseBias.start(); }

    const mix = ctx.createGain(); mix.gain.value = 1;
    const rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0.9;
    carrier.connect(mix); sub.connect(mix); rumble.connect(rumbleGain).connect(mix);
    mix.connect(amp).connect(shaper).connect(body).connect(out);
    // Audible on small speakers: the pulsing exhaust note in the 150–450 Hz range
    const mid = ctx.createBiquadFilter(); mid.type = 'bandpass'; mid.frequency.value = 210; mid.Q.value = 1.1;
    const midGain = ctx.createGain(); midGain.gain.value = smallSpeaker ? 2.6 : 0.6;
    shaper.connect(mid).connect(midGain).connect(out);
    out.connect(master);
    const send = ctx.createGain(); send.gain.value = 0.25; out.connect(send).connect(verb);

    carrier.start(); sub.start(); pulse.start(); rumble.start();

    const setRpm = (rpm, t = 0.25) => {
      const fire = (rpm / 60) * 2;
      const now = ctx.currentTime;
      pulse.frequency.setTargetAtTime(fire, now, t);
      carrier.frequency.setTargetAtTime(fire * 3, now, t);
      sub.frequency.setTargetAtTime(fire * 1.5, now, t);
      body.frequency.setTargetAtTime(220 + (rpm - 700) * 0.35, now, t);
      mid.frequency.setTargetAtTime((smallSpeaker ? 260 : 190) + (rpm - 700) * 0.3, now, t);
    };
    setRpm(720, 0.01);
    return { out, setRpm };
  };

  /* ---------- scroll → mix ---------- */
  const heroProgress = () => {
    if (window.GG && typeof window.GG.heroProgress === 'number') return window.GG.heroProgress;
    const hero = document.querySelector('.hero');
    if (!hero) return 1;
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
    if (!on || !built) return;
    const now = performance.now();
    const y = window.scrollY;
    const dt = Math.max(16, now - lastT);
    const inst = Math.abs(y - lastY) / dt; // px per ms
    velocity += (inst - velocity) * 0.08;
    lastY = y; lastT = now;

    const hp = heroProgress();
    const inHero = sectionVisible('.hero') > 0.05 || hp < 1;
    // Engine wakes with the headlamps (phase 3) and stays while near the car
    const wake = Math.min(1, Math.max(0, (hp - 0.3) / 0.12));
    const nearCar = inHero ? wake : Math.max(sectionVisible('.collection'), sectionVisible('.statement') * 0.6);
    const vineyard = sectionVisible('.experiences');
    const engineLevel = 0.22 * nearCar * (1 - vineyard * 0.9);
    const t = ctx.currentTime;
    engine.out.gain.setTargetAtTime(engineLevel, t, 0.35);
    engine.setRpm(720 + Math.min(900, velocity * 520));

    // Pad opens up in the vineyard, stays darker in the garage
    pad.lp.frequency.setTargetAtTime((smallSpeaker ? 1800 : 1200) + vineyard * 1400, t, 0.8);
    pad.out.gain.setTargetAtTime(0.15 + vineyard * 0.05, t, 0.8);
    roomGain.gain.setTargetAtTime(0.06 * (1 - vineyard * 0.7), t, 0.8);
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
      // iOS: these must happen synchronously inside the tap, before any await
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

  // Pause with the tab, resume when it comes back (only if the visitor had it on)
  document.addEventListener('visibilitychange', () => {
    if (!built) return;
    if (document.hidden) { ctx.suspend(); if (unlockEl) unlockEl.pause(); }
    else if (on) { ctx.resume(); if (unlockEl) unlockEl.play().catch(() => {}); }
  });

  render();
})();
