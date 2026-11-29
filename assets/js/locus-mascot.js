/* ==========================================================================
   LOCUS-SF Interactive Mascot & Sunlit Collector Card Controller
   Handles choreographed entrance (map unfold + triple wave + personalized
   greeting), continuous lively motion, natural blinking + cursor-tracking
   Pixar eye catchlights, 60fps sky-adaptive bokeh stardust canvas, 3D card
   tilt + specular foil glare, interactive sky mood switcher, live Manila PHT
   clock, zone-aware map/wave reactions, magnetic CTA pull & launch burst.
   ========================================================================== */
(() => {
  const PAGE_GREETINGS = {
    'city-landing': 'Explore San Fernando City in 3D or ask for a guide!',
    'city-investor': 'Hi! Need help scoring sites or using the assistant?',
    'city-explorer': 'Tap any property pin to inspect MCE scores & hazards!',
    'city-ranking': 'Compare San Fernando’s top-ranked properties here!',
    'city-details': 'Want to know how this property’s MCE score is built?',
    'city-compare': 'Need help comparing criteria side-by-side?',
    'broker-workspace': 'Track your listings & PRC review steps anytime!',
    'admin-workspace': 'City guide & scoring methodology right at hand!',
    'admin-listings': 'Need MCE criteria or review references?',
    'city-intelligence': 'Filter by barangay or open scoring & FAQ guides!',
    default: 'Hi! I’m your LOCUS-SF guide — click for help & FAQs.'
  };

  const MAP_TIPS = [
    'That’s City Hall, City Plaza & Cathedral right here!',
    'Poro Point & Biday corridors are live on our 3D map!',
    'Every published site is evaluated across 5 MCE criteria!',
    'All 59 San Fernando barangays — folded right in my palm!'
  ];

  const WAVE_TIPS = [
    'Hello! Ready to discover your next opportunity?',
    'Try switching the sky mood in the top-left corner!',
    'Tap any site on the 3D map for instant MCE insights!',
    'I’ll stay right in the bottom-right corner whenever you need help!'
  ];

  const SKY_MODES = [
    { key: 'sunrise', label: 'Sky: Sunrise', icon: '☀', starRGB: '255, 253, 242', bokehRGB: '255, 224, 148' },
    { key: 'bay', label: 'Sky: Coastal Bay', icon: '🌊', starRGB: '240, 253, 255', bokehRGB: '166, 236, 248' },
    { key: 'twilight', label: 'Sky: Twilight', icon: '✦', starRGB: '255, 244, 214', bokehRGB: '248, 190, 152' }
  ];

  let activeSkyIdx = 0;

  function playGentleChime(freq = 587.33) {
    try {
      if (window.LocusSound && typeof window.LocusSound.play === 'function') {
        window.LocusSound.play('click');
        return;
      }
      if (localStorage.getItem('locus_sound_enabled') !== 'true') return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.26, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.025, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.17);
      setTimeout(() => ctx.close().catch(() => {}), 220);
    } catch {
      // Optional non-blocking sound
    }
  }

  /* ------------------------------------------------------------------------
     1. 60fps Sky-Adaptive Bokeh & Twinkling 4-Point Stardust Canvas
     ------------------------------------------------------------------------ */
  let burstParticles = null;

  function initWelcomeParticles() {
    const canvas = document.querySelector('[data-welcome-particles]');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0, h = 0, dpr = 1;
    const pointer = { x: -999, y: -999 };
    const motes = [];
    const bursts = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnMote = (initial = false) => ({
      x: Math.random() * (w || 600),
      y: initial ? Math.random() * ((h || 380) * 0.72) : (h || 380) * 0.72 + Math.random() * 24,
      r: Math.random() < 0.25 ? (3.2 + Math.random() * 4.5) : (1.1 + Math.random() * 2.1),
      vy: 0.18 + Math.random() * 0.34,
      vx: (Math.random() - 0.5) * 0.22,
      phase: Math.random() * Math.PI * 2,
      star: Math.random() < 0.36,
      bokeh: Math.random() < 0.22,
      alpha: 0.34 + Math.random() * 0.54
    });

    const triggerBurst = (originXRatio = 0.32, originYRatio = 0.52, count = 16) => {
      const ox = (w || 600) * originXRatio;
      const oy = (h || 380) * originYRatio;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const spd = 1.2 + Math.random() * 2.5;
        bursts.push({
          x: ox + (Math.random() - 0.5) * 26,
          y: oy + (Math.random() - 0.5) * 26,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.9,
          life: 1.0,
          decay: 0.017 + Math.random() * 0.013,
          size: 2.2 + Math.random() * 3.5,
          star: Math.random() > 0.24
        });
      }
    };
    burstParticles = triggerBurst;

    resize();
    for (let i = 0; i < 36; i++) motes.push(spawnMote(true));
    window.addEventListener('resize', resize, { passive: true });

    const card = canvas.closest('.account-welcome-card');
    if (card) {
      card.addEventListener('mousemove', (ev) => {
        const r = canvas.getBoundingClientRect();
        pointer.x = ev.clientX - r.left;
        pointer.y = ev.clientY - r.top;
      }, { passive: true });
      card.addEventListener('mouseleave', () => { pointer.x = -999; pointer.y = -999; });
    }

    const drawStar = (x, y, r, alpha, rgb) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.9);
      ctx.quadraticCurveTo(r * 0.28, -r * 0.28, r * 1.9, 0);
      ctx.quadraticCurveTo(r * 0.28, r * 0.28, 0, r * 1.9);
      ctx.quadraticCurveTo(-r * 0.28, r * 0.28, -r * 1.9, 0);
      ctx.quadraticCurveTo(-r * 0.28, -r * 0.28, 0, -r * 1.9);
      ctx.fill();
      ctx.restore();
    };

    const tick = (now) => {
      if (!document.hidden && w > 0 && h > 0) {
        const sky = SKY_MODES[activeSkyIdx] || SKY_MODES[0];
        ctx.clearRect(0, 0, w, h);
        const t = now * 0.0018;

        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          m.y -= m.vy;
          m.x += m.vx + Math.sin(t + m.phase) * 0.16;

          const dx = m.x - pointer.x;
          const dy = m.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 80 && dist > 0.1) {
            const push = ((80 - dist) / 80) * 0.95;
            m.x += (dx / dist) * push;
            m.y += (dy / dist) * push;
          }

          if (m.y < -14 || m.x < -14 || m.x > w + 14) {
            motes[i] = spawnMote(false);
            continue;
          }

          const twinkle = 0.55 + 0.45 * Math.sin(t * 2.3 + m.phase);
          const fade = Math.min(1, m.y / 44) * Math.min(1, (h * 0.78 - m.y) / 60);
          const a = Math.max(0, m.alpha * twinkle * fade);
          if (a <= 0.01) continue;

          if (m.bokeh) {
            const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.5);
            g.addColorStop(0, `rgba(${sky.bokehRGB}, ${a * 0.56})`);
            g.addColorStop(1, `rgba(${sky.bokehRGB}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r * 2.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (m.star) {
            drawStar(m.x, m.y, m.r, a, sky.starRGB);
          } else {
            ctx.fillStyle = `rgba(${sky.starRGB}, ${a})`;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        for (let i = bursts.length - 1; i >= 0; i--) {
          const b = bursts[i];
          b.x += b.vx;
          b.y += b.vy;
          b.vx *= 0.97;
          b.vy = b.vy * 0.97 + 0.028;
          b.life -= b.decay;
          if (b.life <= 0) {
            bursts.splice(i, 1);
            continue;
          }
          if (b.star) {
            drawStar(b.x, b.y, b.size * 0.68, b.life, sky.starRGB);
          } else {
            ctx.fillStyle = `rgba(255, 255, 255, ${b.life})`;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    window.setTimeout(() => triggerBurst(0.30, 0.54, 18), 640);
  }

  /* ------------------------------------------------------------------------
     2. Live San Fernando PHT Clock & Interactive Sky Mood Switcher
     ------------------------------------------------------------------------ */
  function initWelcomeAtmosphere() {
    const clockEl = document.querySelector('[data-welcome-clock]');
    const updateClock = () => {
      if (!clockEl) return;
      try {
        const now = new Date();
        const pht = new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60000);
        let hr = pht.getHours();
        const ampm = hr >= 12 ? 'PM' : 'AM';
        hr = hr % 12 || 12;
        const min = String(pht.getMinutes()).padStart(2, '0');
        clockEl.textContent = `${hr}:${min} ${ampm} PHT`;
      } catch {
        clockEl.textContent = 'PHT';
      }
    };
    if (clockEl) {
      updateClock();
      window.setInterval(updateClock, 15000);
    }

    const frame = document.querySelector('[data-welcome-tilt]');
    const toggles = document.querySelectorAll('[data-welcome-sky-toggle]');
    if (!frame || !toggles.length) return;

    const applySky = (idx, celebrate = false) => {
      activeSkyIdx = ((idx % SKY_MODES.length) + SKY_MODES.length) % SKY_MODES.length;
      const mode = SKY_MODES[activeSkyIdx];
      frame.dataset.welcomeSky = mode.key;
      document.querySelectorAll('[data-welcome-sky-label]').forEach(el => { el.textContent = mode.label; });
      document.querySelectorAll('[data-welcome-sky-icon]').forEach(el => { el.textContent = mode.icon; });
      if (celebrate) {
        playGentleChime(activeSkyIdx === 1 ? 659.25 : (activeSkyIdx === 2 ? 523.25 : 587.33));
        if (burstParticles) burstParticles(0.50, 0.34, 20);
        const heroMascot = document.querySelector('[data-auth-arrival] [data-locus-mascot]')?._mascot;
        if (heroMascot && !heroMascot.busy) {
          const skyMsg = mode.key === 'bay'
            ? 'Coastal San Fernando Bay view — fresh and bright!'
            : (mode.key === 'twilight'
              ? 'Twilight over Poro Point Lighthouse!'
              : 'Golden sunrise over San Fernando City!');
          heroMascot.wave(false, skyMsg, true);
        }
      }
    };

    toggles.forEach((btn) => {
      if (btn.dataset.skyWired) return;
      btn.dataset.skyWired = '1';
      btn.addEventListener('click', () => applySky(activeSkyIdx + 1, true));
    });
  }

  /* ------------------------------------------------------------------------
     3. Articulated Interactive Mascot Controller
     ------------------------------------------------------------------------ */
  class MascotController {
    constructor(el) {
      this.el = el;
      this.variant = el.dataset.mascotVariant || 'hero';
      this.bubble = el.querySelector('[data-mascot-bubble]');
      this.busy = false;
      this.mapTipIdx = 0;
      this.waveTipIdx = 0;
      this.timers = new Set();
      this.destroyed = false;
      this.init();
    }

    later(fn, ms) {
      const id = window.setTimeout(() => {
        this.timers.delete(id);
        if (!this.destroyed) fn();
      }, ms);
      this.timers.add(id);
      return id;
    }

    showBubble(text, durationMs = 3200) {
      if (!this.bubble || !text) return;
      this.bubble.textContent = text;
      this.bubble.hidden = false;
      requestAnimationFrame(() => this.bubble.classList.add('is-visible'));
      window.clearTimeout(this.bubbleTimer);
      this.bubbleTimer = this.later(() => {
        this.bubble.classList.remove('is-visible');
        this.later(() => {
          if (!this.bubble.classList.contains('is-visible')) this.bubble.hidden = true;
        }, 260);
      }, durationMs);
    }

    sparkle() {
      this.el.classList.remove('is-sparkling');
      void this.el.offsetWidth;
      this.el.classList.add('is-sparkling');
      this.later(() => this.el.classList.remove('is-sparkling'), 1050);
    }

    pingPin() {
      this.el.classList.remove('is-pin-ping');
      void this.el.offsetWidth;
      this.el.classList.add('is-pin-ping');
      this.later(() => this.el.classList.remove('is-pin-ping'), 1350);
    }

    blink(doubleBlink = false) {
      this.el.classList.remove('is-blinking');
      void this.el.offsetWidth;
      this.el.classList.add('is-blinking');
      this.later(() => {
        this.el.classList.remove('is-blinking');
        if (doubleBlink) {
          this.later(() => this.blink(false), 120);
        }
      }, 190);
    }

    wave(withHop = false, tipText = '', userTriggered = false) {
      this.el.classList.remove('is-waving', 'is-hopping', 'is-user-action');
      void this.el.offsetWidth;
      if (userTriggered) this.el.classList.add('is-user-action');
      this.el.classList.add('is-waving');
      if (withHop) this.el.classList.add('is-hopping');
      this.sparkle();
      if (this.variant === 'hero' && burstParticles) burstParticles(0.20, 0.48, 12);
      if (tipText) this.showBubble(tipText, 3200);
      this.later(() => {
        this.el.classList.remove('is-waving', 'is-hopping', 'is-user-action');
      }, 1150);
    }

    foldAndUnfoldMap(tipText = '', userTriggered = false) {
      if (this.busy) return;
      this.busy = true;
      if (userTriggered) this.el.classList.add('is-user-action');
      this.el.classList.add('is-folding-map');
      if (tipText) this.showBubble(tipText, 3400);

      this.later(() => {
        this.el.classList.remove('is-folding-map');
        this.el.classList.add('is-unfolding-snap');
        this.sparkle();
        this.pingPin();
        if (this.variant === 'hero' && burstParticles) burstParticles(0.36, 0.56, 16);
        this.later(() => {
          this.el.classList.remove('is-unfolding-snap', 'is-user-action');
          this.busy = false;
        }, 380);
      }, 1020);
    }

    playEntrance() {
      this.el.classList.remove('is-entering');
      void this.el.offsetWidth;
      this.el.classList.add('is-entering');
      this.later(() => this.sparkle(), 520);
      this.later(() => this.pingPin(), 820);
      this.later(() => this.blink(false), 1240);
      const greeting = this.el.dataset.mascotGreeting;
      if (greeting && this.variant === 'hero') {
        this.later(() => this.showBubble(greeting, 3600), 920);
      }
      this.later(() => this.el.classList.remove('is-entering'), 1620);
    }

    scheduleBlink() {
      const delay = 2600 + Math.random() * 2200;
      this.later(() => {
        this.blink(Math.random() < 0.28);
        this.scheduleBlink();
      }, delay);
    }

    scheduleIdleDelight() {
      const firstDelay = this.variant === 'hero' ? 4800 : 5400;
      const runCycle = (stepIdx) => {
        if (!this.busy && !document.hidden) {
          if (stepIdx % 2 === 0) {
            this.foldAndUnfoldMap();
          } else {
            this.wave(true);
          }
        }
        const nextDelay = (this.variant === 'hero' ? 5400 : 6800) + Math.random() * 1600;
        this.later(() => runCycle(stepIdx + 1), nextDelay);
      };
      this.later(() => runCycle(0), firstDelay);
    }

    init() {
      this.el._mascot = this;

      if (this.el.dataset.mascotEntrance === 'true') {
        this.playEntrance();
      }

      this.scheduleBlink();
      this.scheduleIdleDelight();

      let hoverCooldown = 0;
      this.el.addEventListener('mouseenter', (ev) => {
        const now = Date.now();
        if (now - hoverCooldown < 1500 || this.busy) return;
        hoverCooldown = now;
        const r = this.el.getBoundingClientRect();
        const relX = (ev.clientX - r.left) / (r.width || 1);
        const relY = (ev.clientY - r.top) / (r.height || 1);
        if (relX > 0.5 && relY > 0.42 && relY < 0.68) {
          this.pingPin();
          this.sparkle();
        } else {
          this.wave(false);
        }
      });

      // Zone-aware click: clicking the 3D map folds/unfolds it with landmark facts; clicking face/hand waves & hops!
      this.el.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = this.el.getBoundingClientRect();
        const hasCoords = e.clientX > 0 || e.clientY > 0;
        const relX = hasCoords ? (e.clientX - r.left) / (r.width || 1) : 0.65;
        const relY = hasCoords ? (e.clientY - r.top) / (r.height || 1) : 0.55;
        const clickedMap = relX > 0.46 && relY > 0.40 && relY < 0.72;

        if (clickedMap || (this.mapTipIdx <= this.waveTipIdx && !hasCoords)) {
          const tip = MAP_TIPS[this.mapTipIdx % MAP_TIPS.length];
          this.mapTipIdx += 1;
          playGentleChime(587.33);
          this.foldAndUnfoldMap(tip, true);
        } else {
          const tip = WAVE_TIPS[this.waveTipIdx % WAVE_TIPS.length];
          this.waveTipIdx += 1;
          playGentleChime(659.25);
          this.wave(true, tip, true);
        }
      });

      // Smooth cursor-tracking head tilt, Pixar eye catchlights & 3D Collector Card tilt
      const cardFrame = this.el.closest('[data-welcome-tilt]');
      const trackContainer = cardFrame || this.el.closest('[data-auth-arrival]') || this.el.closest('.locus-help-mascot-banner');
      if (trackContainer && window.matchMedia('(pointer: fine)').matches) {
        let tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
        const arrivalCard = trackContainer.querySelector('[data-auth-arrival]') || trackContainer;
        const step = () => {
          cx += (tx - cx) * 0.1;
          cy += (ty - cy) * 0.1;
          if (!this.el.classList.contains('is-folding-map') && !this.el.classList.contains('is-waving')) {
            this.el.style.setProperty('--mascot-head-tilt', `${(cx * 4.5).toFixed(2)}deg`);
            this.el.style.setProperty('--mascot-head-x', `${(cx * 3.4).toFixed(2)}px`);
            this.el.style.setProperty('--mascot-head-y', `${(cy * 2.6).toFixed(2)}px`);
          }
          // Subtle live specular eye-shine catchlight tracking
          this.el.style.setProperty('--mascot-eye-x', `${(cx * 2.1).toFixed(2)}px`);
          this.el.style.setProperty('--mascot-eye-y', `${(cy * 1.6).toFixed(2)}px`);

          if (arrivalCard) {
            arrivalCard.style.setProperty('--sun-shift-x', `${(cx * 16).toFixed(1)}px`);
            arrivalCard.style.setProperty('--sun-shift-y', `${(cy * 11).toFixed(1)}px`);
          }
          if (cardFrame && window.innerWidth > 640) {
            cardFrame.style.setProperty('--card-rx', `${(cy * -2.8).toFixed(2)}deg`);
            cardFrame.style.setProperty('--card-ry', `${(cx * 3.4).toFixed(2)}deg`);
            cardFrame.style.setProperty('--glare-x', `${Math.round(52 + cx * 28)}%`);
            cardFrame.style.setProperty('--glare-y', `${Math.round(28 + cy * 26)}%`);
          }
          if (Math.abs(tx - cx) > 0.004 || Math.abs(ty - cy) > 0.004) {
            raf = requestAnimationFrame(step);
          } else {
            raf = null;
          }
        };
        trackContainer.addEventListener('mousemove', (ev) => {
          const r = trackContainer.getBoundingClientRect();
          tx = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1));
          ty = Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1));
          if (!raf) raf = requestAnimationFrame(step);
        }, { passive: true });
        trackContainer.addEventListener('mouseleave', () => {
          tx = 0; ty = 0;
          if (!raf) raf = requestAnimationFrame(step);
        });
      }
    }
  }

  function initMascots() {
    initWelcomeParticles();
    initWelcomeAtmosphere();

    document.querySelectorAll('[data-locus-mascot]').forEach((el) => {
      if (!el._mascot) new MascotController(el);
    });

    // Wire ambient control chips below the Welcome card
    document.querySelectorAll('[data-welcome-mascot-btn]').forEach((btn) => {
      if (btn.dataset.mascotWired) return;
      btn.dataset.mascotWired = '1';
      btn.addEventListener('click', () => {
        const heroMascot = document.querySelector('[data-auth-arrival] [data-locus-mascot]')?._mascot;
        if (!heroMascot) return;
        const mode = btn.dataset.welcomeMascotBtn;
        playGentleChime(mode === 'fold' ? 523.25 : 659.25);
        if (mode === 'fold') {
          heroMascot.foldAndUnfoldMap('Folding & unfolding San Fernando City’s 3D map!', true);
        } else {
          heroMascot.wave(true, 'Hello! Excited to help you explore San Fernando!', true);
        }
      });
    });

    // Magnetic hover + celebratory mascot launch on main Welcome CTA
    const welcomeCta = document.querySelector('[data-welcome-cta]');
    if (welcomeCta && !welcomeCta.dataset.mascotCtaWired) {
      welcomeCta.dataset.mascotCtaWired = '1';
      let lastHover = 0;

      if (window.matchMedia('(pointer: fine)').matches) {
        welcomeCta.addEventListener('mousemove', (ev) => {
          const r = welcomeCta.getBoundingClientRect();
          const mx = ((ev.clientX - r.left) / r.width - 0.5) * 9;
          const my = ((ev.clientY - r.top) / r.height - 0.5) * 6;
          welcomeCta.style.setProperty('--cta-mx', `${mx.toFixed(1)}px`);
          welcomeCta.style.setProperty('--cta-my', `${my.toFixed(1)}px`);
        }, { passive: true });
        welcomeCta.addEventListener('mouseleave', () => {
          welcomeCta.style.setProperty('--cta-mx', '0px');
          welcomeCta.style.setProperty('--cta-my', '0px');
        });
      }

      welcomeCta.addEventListener('mouseenter', () => {
        const now = Date.now();
        if (now - lastHover < 2200) return;
        lastHover = now;
        const heroMascot = document.querySelector('[data-auth-arrival] [data-locus-mascot]')?._mascot;
        if (heroMascot && !heroMascot.busy) heroMascot.wave(false);
        if (burstParticles) burstParticles(0.55, 0.82, 12);
      });

      welcomeCta.addEventListener('click', (ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
        const href = welcomeCta.getAttribute('href');
        if (!href) return;
        ev.preventDefault();
        playGentleChime(698.46);
        const frame = document.querySelector('[data-welcome-tilt]');
        const heroMascot = document.querySelector('[data-auth-arrival] [data-locus-mascot]')?._mascot;
        if (frame) frame.classList.add('is-launching');
        if (heroMascot) heroMascot.wave(true);
        if (burstParticles) burstParticles(0.50, 0.70, 24);
        window.setTimeout(() => { window.location.assign(href); }, 230);
      });

      document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' || ev.defaultPrevented) return;
        const active = document.activeElement;
        if (active && active !== document.body && active.matches('a, button, input, textarea, select')) return;
        welcomeCta.click();
      });
    }

    // Wire mini-action buttons inside Help Center Mascot Banner
    document.querySelectorAll('[data-mascot-action]').forEach((btn) => {
      if (btn.dataset.mascotWired) return;
      btn.dataset.mascotWired = '1';
      btn.addEventListener('click', () => {
        const container = btn.closest('.locus-help-mascot-banner') || document;
        const mascotEl = container.querySelector('[data-locus-mascot]');
        const ctrl = mascotEl?._mascot;
        if (!ctrl) return;
        const action = btn.dataset.mascotAction;
        playGentleChime(action === 'fold' ? 523.25 : 659.25);
        if (action === 'fold') {
          ctrl.foldAndUnfoldMap('Here’s your San Fernando City map!', true);
        } else {
          ctrl.wave(true, 'Happy to help you explore LOCUS-SF!', true);
        }
      });
    });

    // Replay Help Dialog mascot wave when #locusHelpDialog opens
    const helpDialog = document.getElementById('locusHelpDialog');
    if (helpDialog && !helpDialog.dataset.mascotObserved) {
      helpDialog.dataset.mascotObserved = '1';
      const mo = new MutationObserver(() => {
        if (helpDialog.open) {
          const m = helpDialog.querySelector('[data-locus-mascot]')?._mascot;
          if (m) m.playEntrance();
        }
      });
      mo.observe(helpDialog, { attributes: true, attributeFilter: ['open'] });
    }

    // Floating Mascot Companion Button contextual greeting & subtle entrance wave
    const fab = document.querySelector('.locus-floating-help-btn.locus-mascot-fab');
    if (fab && !fab.dataset.mascotFabInit) {
      fab.dataset.mascotFabInit = '1';
      const page = document.body?.dataset?.page || 'default';
      const tipEl = fab.querySelector('[data-mascot-fab-tip]');
      if (tipEl) {
        tipEl.textContent = PAGE_GREETINGS[page] || PAGE_GREETINGS.default;
      }

      const seenKey = `locus.mascot.greeted:${page}`;
      let alreadySeen = false;
      try { alreadySeen = sessionStorage.getItem(seenKey) === '1'; } catch {}
      if (!alreadySeen && page !== 'city-account-welcome') {
        try { sessionStorage.setItem(seenKey, '1'); } catch {}
        window.setTimeout(() => {
          fab.classList.add('is-greeting', 'show-tip');
          window.setTimeout(() => fab.classList.remove('is-greeting'), 900);
          window.setTimeout(() => fab.classList.remove('show-tip'), 4400);
        }, 1200);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMascots);
  } else {
    initMascots();
  }

  window.LocusMascot = { init: initMascots };
})();
