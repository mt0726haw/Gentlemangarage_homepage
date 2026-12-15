/* =====================================================================
   GENTLEMAN'S GARAGE — shared behaviour (all pages)
   Navigation · mobile menu · reveals · forms · booking toggle · transitions
   ===================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const storage = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }
  };
  window.GG = { reduceMotion, storage };

  /* ---------- Navigation background on scroll ---------- */
  const nav = document.querySelector('[data-nav]');
  const progressBar = document.querySelector('.progress__bar');
  const lightSections = [...document.querySelectorAll('[data-nav-light]')];
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (nav) {
        nav.classList.toggle('is-scrolled', y > 40 || document.body.classList.contains('page-sub'));
        const probe = nav.offsetHeight / 2;
        nav.classList.toggle('is-light', lightSections.some((s) => {
          const r = s.getBoundingClientRect();
          return r.top <= probe && r.bottom >= probe;
        }));
      }
      if (progressBar) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        progressBar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      }
      ticking = false;
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  /* ---------- Mobile menu ---------- */
  const toggle = document.querySelector('.nav-toggle');
  const menu = document.getElementById('mobile-menu');
  if (toggle && menu) {
    const label = toggle.querySelector('.nav-toggle__label');
    const open = () => {
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('is-open'));
      toggle.setAttribute('aria-expanded', 'true');
      if (label) label.textContent = 'Close';
      document.body.style.overflow = 'hidden';
      if (window.GG && window.GG.lenis) window.GG.lenis.stop();
      const first = menu.querySelector('a');
      if (first) first.focus({ preventScroll: true });
    };
    const close = (returnFocus = true) => {
      menu.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      if (label) label.textContent = 'Menu';
      document.body.style.overflow = '';
      if (window.GG && window.GG.lenis) window.GG.lenis.start();
      setTimeout(() => { menu.hidden = true; }, reduceMotion ? 0 : 450);
      if (returnFocus) toggle.focus({ preventScroll: true });
    };
    toggle.addEventListener('click', () => (toggle.getAttribute('aria-expanded') === 'true' ? close() : open()));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') close();
    });
  }

  /* ---------- Split headings into words for staggered reveals ---------- */
  const splitWords = (el) => {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const parts = child.textContent.split(/(\s+)/);
          const frag = document.createDocumentFragment();
          parts.forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const line = document.createElement('span');
            line.className = 'line';
            const inner = document.createElement('span');
            inner.textContent = part;
            inner.style.setProperty('--i', i++);
            line.appendChild(inner);
            frag.appendChild(line);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      });
    };
    el.setAttribute('aria-label', el.textContent.trim().replace(/\s+/g, ' '));
    walk(el);
    el.querySelectorAll('.line').forEach((l) => l.setAttribute('aria-hidden', 'true'));
  };
  document.querySelectorAll('[data-split]').forEach(splitWords);

  /* ---------- Reveal on scroll ---------- */
  const revealEls = document.querySelectorAll('[data-reveal], [data-split]');
  if ('IntersectionObserver' in window && !reduceMotion) {
    // small stagger for siblings revealed together
    const io = new IntersectionObserver((entries) => {
      let n = 0;
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.style.setProperty('--d', `${Math.min(n++, 4) * 0.08}s`);
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    // Image masks start as soon as any part is on screen, so no column sits empty
    const maskIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); maskIO.unobserve(e.target); } });
    }, { threshold: 0 });
    revealEls.forEach((el) => (el.dataset.reveal === 'mask' ? maskIO : io).observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Current section in navigation ---------- */
  const navLinks = [...document.querySelectorAll('.site-nav__links a[href^="#"]')];
  if (navLinks.length && 'IntersectionObserver' in window) {
    const map = new Map(navLinks.map((a) => [a.getAttribute('href').slice(1), a]));
    const sectionObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const link = map.get(entry.target.id);
        navLinks.forEach((a) => a.classList.toggle('is-current', a === link));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('main > section[id], .site-footer').forEach((s) => sectionObs.observe(s));
  }

  /* ---------- Preselect interest from CTA ---------- */
  document.querySelectorAll('[data-interest]').forEach((a) => {
    a.addEventListener('click', () => {
      const select = document.getElementById('f-interest');
      if (select) select.value = a.dataset.interest;
    });
  });

  /* ---------- Booking teaser toggle (developer feature, kept from v1) ----------
     Enable with ?booking=on or localStorage.setItem('gg_booking_enabled', 'true') */
  const bookingSection = document.getElementById('booking-section');
  if (bookingSection) {
    const params = new URLSearchParams(window.location.search);
    const enabled = storage.get('gg_booking_enabled') === 'true' || params.get('booking') === 'on';
    if (enabled) {
      bookingSection.hidden = false;
      bookingSection.style.display = '';
      storage.set('gg_booking_enabled', 'true');
    }
  }

  /* ---------- Booking option selection ---------- */
  document.querySelectorAll('.booking-option').forEach((opt) => {
    opt.setAttribute('tabindex', '0');
    opt.setAttribute('role', 'radio');
    const select = () => {
      document.querySelectorAll('.booking-option').forEach((o) => { o.classList.remove('selected'); o.setAttribute('aria-checked', 'false'); });
      opt.classList.add('selected');
      opt.setAttribute('aria-checked', 'true');
      const radio = opt.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    };
    opt.addEventListener('click', select);
    opt.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
  });

  /* ---------- Forms ----------
     Static hosting: if a form gets an `action` (e.g. a Formspree endpoint) it is
     submitted via fetch; otherwise the enquiry is acknowledged locally. */
  document.querySelectorAll('form').forEach((form) => {
    if (form.dataset.noHandler !== undefined) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = form.querySelector('.form__status');
      let valid = true;
      form.querySelectorAll('[required]').forEach((input) => {
        const ok = input.value.trim() !== '' && (input.type !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value));
        const field = input.closest('.field');
        if (field) field.classList.toggle('is-invalid', !ok);
        input.setAttribute('aria-invalid', String(!ok));
        if (!ok) valid = false;
      });
      if (!valid) {
        if (status) status.textContent = 'Please complete the highlighted fields.';
        const firstInvalid = form.querySelector('[aria-invalid="true"]');
        if (firstInvalid) firstInvalid.focus();
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      const btnText = btn ? btn.innerHTML : '';
      if (btn) btn.disabled = true;
      try {
        const action = form.getAttribute('action');
        if (action) {
          const res = await fetch(action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
          if (!res.ok) throw new Error('Request failed');
        }
        if (!action && form.dataset.mailto) {
          // No form service yet: hand the enquiry to the visitor's mail app
          const data = new FormData(form);
          const body = [...data.entries()].map(([k, v]) => `${k}: ${v}`).join('\n');
          window.location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent('Enquiry — Gentleman\'s Garage')}&body=${encodeURIComponent(body)}`;
          if (status) status.textContent = 'Your mail app opens with the enquiry — please send it from there.';
        } else if (!action) {
          // Nothing is connected: say so honestly instead of a false confirmation
          if (status) status.textContent = 'Online enquiries are not open yet. Please contact us directly.';
          return;
        } else {
          if (status) status.textContent = 'Thank you. We will be in touch personally.';
          if (btn) btn.innerHTML = '<span>Thank you</span>';
          form.reset();
        }
      } catch (err) {
        if (status) status.textContent = 'Sorry — your message could not be sent. Please try again later.';
      } finally {
        setTimeout(() => { if (btn) { btn.disabled = false; btn.innerHTML = btnText; } }, 3200);
      }
    });
  });

  /* ---------- Soft page transitions ----------
     Browsers with cross-document View Transitions use the CSS rule; others get a veil fade. */
  const supportsVT = 'onpagereveal' in window;
  if (!reduceMotion && !supportsVT) {
    const veil = document.createElement('div');
    veil.className = 'page-veil';
    veil.setAttribute('aria-hidden', 'true');
    document.body.appendChild(veil);
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== '_self') return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.hash) return;
      e.preventDefault();
      veil.classList.add('is-active');
      setTimeout(() => { window.location.href = url.href; }, 420);
    });
    window.addEventListener('pageshow', () => veil.classList.remove('is-active'));
  }
})();
