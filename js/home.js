/* =====================================================================
   GENTLEMAN'S GARAGE — homepage choreography (GSAP + ScrollTrigger)
   Everything here is scrubbed by scroll position and fully reversible.
   ===================================================================== */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  const stage = document.querySelector('.hero__stage');
  const q = (s, r = document) => r.querySelector(s);
  const qa = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- Collection gallery (works without GSAP) ---------- */
  const gallery = q('[data-gallery]');
  if (gallery) {
    const slides = qa('.gallery__slide', gallery);
    const thumbs = qa('.gallery__thumbs button', gallery);
    const counter = q('[data-gallery-current]', gallery);
    let index = 0;
    gallery.style.setProperty('--gp', (1 / slides.length).toFixed(4));
    const show = (next) => {
      next = (next + slides.length) % slides.length;
      if (next === index) return;
      gallery.style.setProperty('--gp', ((next + 1) / slides.length).toFixed(4));
      const prev = slides[index];
      prev.classList.remove('is-active');
      prev.classList.add('is-leaving');
      setTimeout(() => prev.classList.remove('is-leaving'), 1150);
      slides[next].classList.add('is-active');
      thumbs.forEach((t, i) => { t.classList.toggle('is-active', i === next); t.setAttribute('aria-pressed', String(i === next)); });
      if (counter) counter.textContent = String(next + 1).padStart(2, '0');
      index = next;
    };
    // While the showroom is pinned (desktop), buttons scroll to the matching position.
    const go = (i) => {
      i = (i + slides.length) % slides.length;
      if (gallery.goTo) gallery.goTo(i); else show(i);
    };
    gallery.show = show;
    gallery.count = slides.length;
    q('[data-gallery-prev]', gallery).addEventListener('click', () => go(index - 1));
    q('[data-gallery-next]', gallery).addEventListener('click', () => go(index + 1));
    thumbs.forEach((t, i) => t.addEventListener('click', () => go(i)));
    gallery.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    });
    let startX = null;
    const stageEl = q('.gallery__stage', gallery);
    stageEl.addEventListener('pointerdown', (e) => { startX = e.clientX; });
    stageEl.addEventListener('pointerup', (e) => {
      if (startX === null) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
      startX = null;
    });
  }

  /* ---------- Vineyard film: play only while visible ---------- */
  const video = q('.exp-video');
  if (video) {
    if (reduceMotion) {
      video.setAttribute('controls', '');
    } else if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) { video.play().catch(() => {}); } else { video.pause(); }
      }, { threshold: 0.35 }).observe(video);
    }
  }

  /* ---------- Intelligence steps → overlay highlight ---------- */
  const intelFigure = q('[data-intel-figure]');
  const steps = qa('.intel__step');
  const activateStep = (n) => {
    if (!intelFigure) return;
    intelFigure.dataset.active = n;
    steps.forEach((s) => s.classList.toggle('is-active', s.dataset.step === String(n)));
  };
  if (!hasGSAP && 'IntersectionObserver' in window) {
    const so = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) activateStep(e.target.dataset.step); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach((s) => so.observe(s));
  }

  /* ---------- Static fallback ---------- */
  if (!hasGSAP || reduceMotion || !stage) {
    if (stage) stage.classList.add('is-static');
    steps.forEach((s) => s.classList.add('is-active'));
    if (hasGSAP && intelFigure) {
      ScrollTrigger.create({}); // keep plugin initialised; nothing else to do
    }
    if (reduceMotion && 'IntersectionObserver' in window) {
      const so = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting && intelFigure) intelFigure.dataset.active = e.target.dataset.step; });
      }, { rootMargin: '-45% 0px -45% 0px' });
      steps.forEach((s) => so.observe(s));
    }
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  const mm = gsap.matchMedia();

  /* ---------- Lenis: the single smooth-scroll engine (desktop, fine pointer) ---------- */
  let lenis = null;
  if (window.Lenis && window.matchMedia('(pointer: fine)').matches) {
    lenis = new window.Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true
    });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    window.GG = window.GG || {};
    window.GG.lenis = lenis;
    // In-page links glide with Lenis and stop below the fixed navigation
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || a.classList.contains('skip-link') || e.defaultPrevented) return;
      const id = a.getAttribute('href');
      if (id.length < 2) return;
      const el = document.querySelector(id);
      if (!el) return;
      e.preventDefault();
      // scroll-padding-top in the CSS already keeps the target clear of the navigation
      lenis.scrollTo(id === '#top' ? 0 : el);
      history.pushState(null, '', id);
    });
    window.addEventListener('load', () => lenis.resize());
  }
  const isSmall = () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;

  /* ---------- Split hero headline into letters ---------- */
  const letters = q('[data-letters]');
  if (letters) {
    const text = letters.textContent;
    letters.textContent = '';
    text.split(' ').forEach((word, wi) => {
      if (wi) { const sp = document.createElement('span'); sp.className = 'sp'; sp.innerHTML = '&nbsp;'; letters.appendChild(sp); }
      const w = document.createElement('span');
      w.className = 'word';
      [...word].forEach((ch) => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; w.appendChild(s); });
      letters.appendChild(w);
    });
  }

  /* ---------- Dust particles (positions are a pure function of scroll progress) ---------- */
  const canvas = q('.hero__dust');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let particles = [];
  let dustProgress = 0;
  let dustQueued = false;
  const seedRandom = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const setupDust = () => {
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(stage.clientWidth * dpr);
    canvas.height = Math.round(stage.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rnd = seedRandom(11);
    const count = isSmall() ? 0 : 110;
    particles = Array.from({ length: count }, () => ({
      x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.5, v: 0.4 + rnd() * 0.9, ph: rnd() * Math.PI * 2
    }));
    drawDust();
  };
  const drawDust = () => {
    dustQueued = false;
    if (!ctx || !particles.length) return;
    const w = stage.clientWidth, h = stage.clientHeight, p = dustProgress;
    const portrait = h > w;
    ctx.clearRect(0, 0, w, h);
    for (const pt of particles) {
      const x = ((pt.x + Math.sin(pt.ph + p * 7) * 0.025 + p * 0.06 * pt.v) % 1 + 1) % 1;
      const y = ((pt.y - p * 0.45 * pt.v) % 1 + 1) % 1;
      const beamCentre = portrait ? 0.86 - y * 0.55 : 0.34 + y * 0.42; // shafts follow the window light
      const beam = Math.exp(-((x - beamCentre) ** 2) / 0.018);
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(pt.ph * 3 + p * 26 * pt.v));
      const a = (0.08 + 0.8 * beam) * twinkle;
      ctx.fillStyle = `rgba(255, 222, 176, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x * w, y * h, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const queueDust = (p) => {
    dustProgress = p;
    if (!dustQueued) { dustQueued = true; requestAnimationFrame(drawDust); }
  };

  /* ---------- HERO: 5-phase cinematic timeline ---------- */
  const chapters = qa('.hero__chapters li');
  const phaseOf = (p) => (p < 0.1 ? 0 : p < 0.3 ? 1 : p < 0.5 ? 2 : p < 0.75 ? 3 : 4);
  let lastPhase = -1;

  mm.add({ small: '(max-width: 767px), (pointer: coarse)', large: '(min-width: 768px) and (pointer: fine)' }, (c) => {
    const small = c.conditions.small;
    const plate = q('.hero__plate');
    const camera = q('.hero__camera');
    const f1 = q('.hero__frame--1'), f2 = q('.hero__frame--2'), f3 = q('.hero__frame--3');
    const lamps = qa('.hero__lamp');
    const chars = qa('.hero__letters .ch');

    gsap.set([f1, f2, f3], { opacity: 0 });
    gsap.set(plate, { scale: 1.22 });
    gsap.set(lamps, { opacity: 0, scale: 0.55 });
    gsap.set('.hero__title', { opacity: 0 });
    gsap.set(chars, { yPercent: 115, opacity: 0 });
    gsap.set('.hero__crest-ring', { strokeDashoffset: 1 });
    gsap.set('.hero__crest-text', { opacity: 0 });
    gsap.set('.hero__rule', { scaleX: 0 });
    gsap.set('.hero__sub', { opacity: 0, y: 14 });
    gsap.set('.hero__inside', { opacity: 0, scale: 1.35 });

    setupDust();

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: '.hero',
        start: 'top top',
        end: () => `+=${window.innerHeight * (small ? 2.6 : 4)}`,
        pin: stage,
        scrub: small ? 0.5 : 1,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onRefresh: setupDust,
        onUpdate: (self) => {
          const p = self.progress;
          if (window.GG) window.GG.heroProgress = p;
          queueDust(p);
          const ph = phaseOf(p);
          if (ph !== lastPhase) { chapters.forEach((li, i) => li.classList.toggle('is-active', i === ph)); lastPhase = ph; }
        }
      }
    });

    // Phase 1 (0–10): darkness, logo, line
    tl.to('.hero__intro', { opacity: 0, y: -24, duration: 4 }, 7);

    // Phase 2 (10–30): silhouette, warm reflections, gentle zoom
    tl.to(f1, { opacity: 1, duration: 12, ease: 'power1.inOut' }, 10)
      .to(plate, { scale: 1.12, duration: 20 }, 10)
      .to('.hero__sheen', { opacity: 1, duration: 3 }, 14)
      .fromTo('.hero__sheen', { backgroundPosition: '140% 0' }, { backgroundPosition: '-40% 0', duration: 16, ease: 'power1.inOut' }, 14)
      .to('.hero__sheen', { opacity: 0, duration: 4 }, 28);

    // Phase 3 (30–50): headlights, garage appears, light shafts, dust
    tl.to(f2, { opacity: 1, duration: 7, ease: 'power2.out' }, 30)
      .to(lamps, { opacity: 1, scale: 1, duration: 10, ease: 'power2.out', stagger: 1.5 }, 31)
      .to(f3, { opacity: 1, duration: 12, ease: 'power1.inOut' }, 38)
      .to('.hero__beams', { opacity: 1, duration: 14 }, 36)
      .to(canvas, { opacity: 1, duration: 12 }, 36)
      .to(plate, { scale: 1.06, duration: 20 }, 30);

    // Phase 4 (50–75): full reveal, slow camera move, logo + headline
    tl.fromTo(camera, { xPercent: small ? 0 : 1.8 }, { xPercent: small ? 0 : -1.8, duration: 25 }, 50)
      .to(plate, { scale: 1, duration: 25 }, 50)
      .to(lamps, { opacity: 0.65, duration: 10 }, 52)
      .to('.hero__title', { opacity: 1, duration: 1 }, 51)
      .to('.hero__shade', { opacity: 1, duration: 6 }, 50)
      .to('.hero__crest-ring', { strokeDashoffset: 0, duration: 8, ease: 'power2.inOut', stagger: 1 }, 51)
      .to('.hero__crest-text', { opacity: 1, duration: 4 }, 56)
      .to(chars, { yPercent: 0, opacity: 1, duration: 4, ease: 'power3.out', stagger: 0.38 }, 53)
      .to('.hero__rule', { scaleX: 1, duration: 5, ease: 'power2.out' }, 61)
      .to('.hero__sub', { opacity: 1, y: 0, duration: 5, ease: 'power2.out' }, 63);

    // Phase 5 (75–100): camera pushes into the grille, headline leaves, detail takes over
    tl.to('.hero__title', { opacity: 0, y: -40, duration: 7, ease: 'power1.in' }, 75)
      .to('.hero__shade', { opacity: 0, duration: 8 }, 77)
      .to(plate, { scale: small ? 2.4 : 3.4, duration: 14, ease: 'power2.in' }, 76)
      .to(camera, { xPercent: 0, duration: 12 }, 76)
      .to('.hero__beams', { opacity: 0, duration: 10 }, 80)
      .to(canvas, { opacity: 0, duration: 10 }, 86)
      .to('.hero__caption', { opacity: 1, duration: 5 }, 88)
      .to('.hero__inside', { opacity: 1, duration: 7, ease: 'power1.inOut' }, 86)
      .to('.hero__inside', { scale: 1, duration: 13, ease: 'power2.out' }, 86)
      .to({}, { duration: 1 }, 99);

    return () => { gsap.set('.hero__intro', { clearProps: 'all' }); };
  });

  /* ---------- Statement: inside the car, type sliding across ---------- */
  if (q('.statement')) {
    const st = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: '.statement', start: 'top top', end: 'bottom bottom', scrub: 1 }
    });
    st.fromTo('.statement__media', { scale: 1 }, { scale: 1.14, duration: 10 }, 0)
      .fromTo('.statement__shade', { opacity: 0.35 }, { opacity: 1, duration: 6 }, 0)
      .fromTo('.statement__band--a', { xPercent: 4 }, { xPercent: -38, duration: 10 }, 0)
      .fromTo('.statement__band--b', { xPercent: -42 }, { xPercent: -6, duration: 10 }, 0)
      .fromTo('.statement__band', { opacity: 0 }, { opacity: 1, duration: 2 }, 0.5)
      .fromTo('.st-l > *', { yPercent: 110 }, { yPercent: 0, duration: 2.5, stagger: 0.8, ease: 'power3.out' }, 1.5)
      .fromTo('.statement__copy', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 2, ease: 'power2.out' }, 3.2)
      .to('.statement__text, .statement__band', { opacity: 0, y: -30, duration: 2 }, 8)
      .to('.statement__media', { opacity: 0.15, duration: 2 }, 8);
  }

  /* ---------- Collection showroom: scroll switches the view (desktop) ---------- */
  mm.add('(min-width: 961px) and (pointer: fine)', () => {
    if (!gallery || !gallery.show) return;
    const n = gallery.count;
    gallery.classList.add('is-pinned');
    const navH = () => (q('[data-nav]') ? q('[data-nav]').offsetHeight : 76);
    const trigger = ScrollTrigger.create({
      trigger: gallery,
      start: () => `top ${navH() + 24}px`,
      end: () => `+=${window.innerHeight * 0.75 * (n - 1)}`,
      pin: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      snap: { snapTo: 1 / (n - 1), duration: { min: 0.2, max: 0.6 }, ease: 'power2.inOut' },
      onUpdate: (self) => gallery.show(Math.round(self.progress * (n - 1)))
    });
    gallery.goTo = (i) => {
      const y = trigger.start + (trigger.end - trigger.start) * (i / (n - 1));
      if (lenis) lenis.scrollTo(y); else window.scrollTo({ top: y, behavior: 'smooth' });
    };
    ScrollTrigger.refresh();
    return () => { gallery.classList.remove('is-pinned'); delete gallery.goTo; };
  });

  /* ---------- Parallax on editorial images ---------- */
  qa('[data-parallax]').forEach((img) => {
    const amount = parseFloat(img.dataset.parallax) || 6;
    gsap.fromTo(img, { yPercent: -amount }, {
      yPercent: amount, ease: 'none',
      scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true }
    });
  });

  /* ---------- Intelligence: active step drives the overlay ---------- */
  steps.forEach((step) => {
    ScrollTrigger.create({
      trigger: step, start: 'top 58%', end: 'bottom 42%',
      onToggle: (self) => { if (self.isActive) activateStep(step.dataset.step); }
    });
  });

  /* ---------- Experiences: from the garage into the vineyard ---------- */
  const win = q('.exp-intro__window');
  if (win) {
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: '.exp-intro', start: 'top top', end: 'bottom bottom', scrub: 1 }
    });
    tl.to('.exp-intro__pre', { opacity: 0, y: -30, duration: 2 }, 0.6)
      .fromTo(win, { clipPath: 'circle(0% at 50% 52%)' }, { clipPath: 'circle(76% at 50% 52%)', duration: 6, ease: 'power2.inOut' }, 1.6)
      .fromTo(q('img', win), { scale: 1.25 }, { scale: 1, duration: 7 }, 0.5)
      .fromTo('.exp-intro__mist', { opacity: 0 }, { opacity: 0.8, duration: 2 }, 1.6)
      .to('.exp-intro__mist', { opacity: 0.15, duration: 3.5 }, 4)
      .to('.exp-intro__text', { opacity: 1, duration: 2 }, 5.5)
      .fromTo('.exp-intro__text .display', { y: 40 }, { y: 0, duration: 2.5, ease: 'power2.out' }, 5.5);
  }

  /* ---------- Vineyard morning mist (Vanta.js fog) ----------
     One job: haze over the vines that lifts as the view opens. Desktop only;
     libraries load lazily near the section; the effect is destroyed offscreen. */
  const mist = q('.exp-intro__mist');
  const webgl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } })();
  if (mist && webgl && window.matchMedia('(min-width: 901px) and (pointer: fine)').matches) {
    let effect = null, loading = null;
    const load = (src) => new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
    const libs = () => loading || (loading = load('assets/vendor/three.r134.min.js').then(() => load('assets/vendor/vanta.fog.min.js')));
    const startMist = () => libs().then(() => {
      if (effect || !window.VANTA || !window.VANTA.FOG) return;
      effect = window.VANTA.FOG({
        el: mist, THREE: window.THREE,
        mouseControls: false, touchControls: false, gyroControls: false,
        highlightColor: 0xe9d3a8, midtoneColor: 0xa9784f, lowlightColor: 0x3b2024, baseColor: 0x000000,
        blurFactor: 0.62, speed: 0.5, zoom: 0.7
      });
      if (effect && effect.renderer) effect.renderer.setPixelRatio(1);
    }).catch(() => { /* no mist: the photo stays as it is */ });
    const stopMist = () => { if (effect) { effect.destroy(); effect = null; } };
    new IntersectionObserver(([e]) => (e.isIntersecting ? startMist() : stopMist()), { rootMargin: '300px 0px' })
      .observe(q('.exp-intro'));
  }

  /* ---------- Experiences: horizontal gallery (desktop) ---------- */
  mm.add('(min-width: 901px)', () => {
    const track = q('[data-exp-track]');
    const wrap = q('.exp-track-wrap');
    if (!track || !wrap) return;
    const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
    const move = gsap.to(track, {
      x: () => -distance(), ease: 'none',
      scrollTrigger: {
        trigger: wrap, start: 'top top', end: () => `+=${distance()}`,
        pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1
      }
    });
    qa('.exp-panel__media img, .exp-panel__media video', track).forEach((m) => {
      gsap.fromTo(m, { xPercent: -6 }, {
        xPercent: 6, ease: 'none',
        scrollTrigger: { trigger: m.parentElement, containerAnimation: move, start: 'left right', end: 'right left', scrub: true }
      });
    });
  });

  /* ---------- Refresh once all images are decoded (layout may shift) ---------- */
  window.addEventListener('load', () => ScrollTrigger.refresh());
})();
