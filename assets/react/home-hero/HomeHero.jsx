import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LazyMotion, domAnimation, m, useSpring } from 'framer-motion';

function useHeroMotion() {
  const scene = useRef(null);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [arrivalReset, setArrivalReset] = useState(false);
  const arrivalFrame = useRef(0);
  const x = useSpring(0, { stiffness: 55, damping: 26, mass: 1.1 });
  const y = useSpring(0, { stiffness: 55, damping: 26, mass: 1.1 });
  const enabled = ready;
  const running = enabled && inView && visible && !menuOpen && !dialogOpen;
  const replay = useCallback(() => {
    if (document.documentElement.dataset.homeMotion !== 'on' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setArrivalReset(true);
    cancelAnimationFrame(arrivalFrame.current);
    arrivalFrame.current = requestAnimationFrame(() => {
      arrivalFrame.current = requestAnimationFrame(() => setArrivalReset(false));
    });
  }, []);

  useEffect(() => {
    const element = scene.current;
    if (!element) return;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const preferenceChange = () => setReady(document.documentElement.dataset.homeMotion === 'on' || !preference.matches);
    preferenceChange();
    preference.addEventListener('change', preferenceChange);
    const measure = () => { const bounds = element.getBoundingClientRect(); setInView(bounds.bottom > 0 && bounds.top < innerHeight); };
    measure();
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => setInView(entries[0].isIntersecting), { threshold: 0 }) : null;
    observer?.observe(element);
    const visibility = () => setVisible(!document.hidden);
    const navigation = event => setMenuOpen(Boolean(event.detail?.open));
    let wasDialogOpen = false;
    const modalChange = () => {
      const open = Boolean(document.querySelector('dialog[open]:not([data-city-map-viewport]), [data-city-map-viewport]:modal'));
      setDialogOpen(open);
      if (wasDialogOpen && !open) replay();
      wasDialogOpen = open;
    };
    const modalObserver = new MutationObserver(modalChange);
    modalObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    modalChange();
    const pagehide = () => setVisible(false);
    visibility();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', pagehide);
    window.addEventListener('pageshow', visibility);
    window.addEventListener('sfc:navigation-change', navigation);
    if (!observer) window.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer?.disconnect();
      modalObserver.disconnect();
      cancelAnimationFrame(arrivalFrame.current);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('pageshow', visibility);
      window.removeEventListener('sfc:navigation-change', navigation);
      window.removeEventListener('scroll', measure);
      preference.removeEventListener('change', preferenceChange);
    };
  }, [replay]);

  useEffect(() => {
    if (!running) { x.stop(); y.stop(); }
    if (!enabled) { x.jump(0); y.jump(0); }
  }, [enabled, running, x, y]);

  const pointer = event => {
    if (!running || event.pointerType !== 'mouse' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontal = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1));
    const vertical = Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1));
    x.set(horizontal * 8);
    y.set(vertical * 5);
  };
  const reset = () => { if (running) { x.set(0); y.set(0); } };
  return { scene, enabled, activated: enabled, running, x, y, pointer, reset, arrivalReset, obscured: dialogOpen || menuOpen };
}

/** Native page-position readout across the 7 homepage sections. */
function PageProgress() {
  const [stage, setStage] = useState(1);
  useEffect(() => {
    const sections = ['locus-react-hero', 'at-a-glance', 'incentive-recipients', 'why-invest', 'properties', 'investment-concierge', 'about'].map(id => document.getElementById(id));
    let frame = 0;
    const update = () => {
      frame = 0;
      let next = 1;
      const threshold = Math.min(innerHeight * .4, 260);
      sections.forEach((section, index) => { if (section && section.getBoundingClientRect().top <= threshold) next = index + 1; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) next = sections.length;
      setStage(previous => previous === next ? previous : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('pageshow', schedule);
    update();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('pageshow', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="ios-hero-progress hr-flex hr-items-center hr-gap-2" role="img" aria-label={`Page section ${stage} of 7`}>
      <span>{String(stage).padStart(2, '0')}</span>
      <span className="ios-hero-progress-track hr-flex hr-gap-1" aria-hidden="true">
        {[1, 2, 3, 4, 5, 6, 7].map(number => <span key={number} className={number <= stage ? 'is-current' : ''} />)}
      </span>
      <span className="ios-hero-progress-total">07</span>
    </div>
  );
}

export function HomeHero({ basePath = '', assetBase, availability, listingCount = '0', birRows = '1,542' }) {
  const motion = useHeroMotion();
  const rootPrefix = String(basePath || '').replace(/\/$/, '');
  const landValuesHref = `${rootPrefix}/zoning-land-values.php`;
  const marketLabel = `San Fernando market data: ${birRows} official BIR zonal rows and ${availability}`;

  return (
    <LazyMotion features={domAnimation} strict>
      <section
        ref={motion.scene}
        className="city-hero ios-hero ed-hero hr-relative hr-isolate hr-overflow-hidden hr-rounded-[28px]"
        aria-labelledby="heroTitle"
        data-motion={motion.enabled ? (motion.running ? 'running' : 'paused') : 'off'}
        data-motion-choice={motion.enabled ? 'on' : 'off'}
        data-motion-activated={motion.activated ? 'true' : 'false'}
        data-arrival-reset={motion.arrivalReset ? 'true' : 'false'}
        data-hero-obscured={motion.obscured ? 'true' : 'false'}
        onPointerMove={motion.pointer}
        onPointerLeave={motion.reset}
        onPointerCancel={motion.reset}
      >
        <m.div className="ios-hero-scene" style={{ x: motion.x, y: motion.y }}>
          <div className="ios-hero-photo-reveal">
            <picture>
              <source media="(max-width: 720px)" srcSet={`${assetBase}/images/landing-city-coast-mobile.webp`} width="960" height="1340" />
              <img
                className="ios-hero-photo hr-absolute hr-inset-0 hr-h-full hr-w-full hr-object-cover"
                src={`${assetBase}/images/landing-city.jpg`}
                width="1920"
                height="1080"
                alt="Aerial view of San Fernando City, La Union."
                fetchPriority="high"
              />
            </picture>
          </div>
        </m.div>

        <div className="ios-hero-light hr-pointer-events-none hr-absolute hr-inset-0" aria-hidden="true" />
        <div className="ios-hero-aurora hr-pointer-events-none" aria-hidden="true" />
        <div className="ios-hero-vignette hr-pointer-events-none hr-absolute hr-inset-0" aria-hidden="true" />
        <div className="ios-hero-arrival-light" aria-hidden="true" />
        <svg className="ios-hero-arrival-frame" viewBox="0 0 1000 600" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="heroArrivalStroke" x1="0" y1="0" x2="1000" y2="600" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fff4e2" />
              <stop offset=".52" stopColor="#ffffff" />
              <stop offset="1" stopColor="#de6671" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="996" height="596" rx="25" pathLength="100" stroke="url(#heroArrivalStroke)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>

        <div className="ios-hero-layout ed-hero-layout hr-relative hr-z-10 hr-grid hr-min-w-0">
          <div className="ed-hero-statement">
            <div className="ed-hero-authority">
              <strong>San Fernando City, La Union</strong>
              <span>LEBDO &middot; City Assessor &middot; CICTO</span>
            </div>

            <div id="heroTitle">
              <h1 className="ed-hero-mobile-title">Find your next<br />business site.</h1>
              <h1 className="ios-hero-title ed-hero-pillars" aria-label="Locate. Evaluate. Invest.">
                <span className="ed-pillar ed-pillar-left">
                  <span className="ed-pillar-word">Locate.</span>
                  <span className="ed-pillar-meta">
                    <span className="ed-pillar-copy">Mapped sites across{' '}<br />59 barangays</span>
                    <span className="ed-site-stack" aria-hidden="true">
                      <img src={`${assetBase}/images/landing-FabroBldg.jpg`} alt="" width="26" height="26" loading="eager" />
                      <img src={`${assetBase}/images/landing-LaFinns.jpg`} alt="" width="26" height="26" loading="eager" />
                      <img src={`${assetBase}/images/landing-Property1.jpg`} alt="" width="26" height="26" loading="eager" />
                    </span>
                  </span>
                </span>

                <span className="ed-pillar ed-pillar-center">
                  <span className="ed-pillar-word is-accent">Evaluate.</span>
                  <span className="ed-pillar-meta">
                    <span className="ed-pillar-copy">Official BIR DO <span className="ed-bir-order">045-2019</span>{' '}<br />&amp; MCE site scoring</span>
                  </span>
                </span>

                <span className="ed-pillar ed-pillar-right">
                  <span className="ed-pillar-word">Invest.</span>
                  <span className="ed-pillar-meta">
                    <span className="ed-pillar-copy">Verified properties in{' '}<br />San Fernando City</span>
                  </span>
                </span>
              </h1>
            </div>

            <p className="ed-hero-summary">Compare site scores and BIR land values across 59 barangays.</p>
          </div>

          {/* Clean Restrained Bottom Row */}
          <div className="ios-hero-bottom ed-hero-bottom hr-grid hr-items-end">
            <a className="ed-hero-spot-card" href={landValuesHref} aria-label={marketLabel}>
              <div className="ed-spot-top">
                <span className="ed-spot-title">San Fernando{' '}<br />Market Data</span>
                <img src={`${assetBase}/images/logoLocusRedBlue.png`} width="26" height="26" alt="" className="ed-spot-mark" />
              </div>
              <div className="ed-spot-stats">
                <div className="ed-spot-stat">
                  <strong>{birRows}</strong>
                  <span>BIR Zonal Rows</span>
                </div>
                <div className="ed-spot-stat is-hero-metric">
                  <strong>{listingCount}</strong>
                  <span>Active Listings</span>
                </div>
              </div>
            </a>

            <div className="ed-hero-center">
              <a className="ed-whisper-anchor" href="#at-a-glance" aria-label="Scroll to San Fernando city overview" data-locus-press="press">
                <span>Start with an idea.<br />Find its place in San Fernando.</span>
              </a>
              <PageProgress />
            </div>

            <a className="ios-hero-cta ed-hero-cta" href="#properties" data-locus-press="lift">
              <span>Explore properties</span>
              <svg className="ed-cta-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 17 17 7" />
                <path d="M8 7h9v9" />
              </svg>
            </a>
          </div>
        </div>
      </section>
      <a className="ed-hero-market-link" href={landValuesHref} aria-label={marketLabel}>
        <div className="ed-hero-market-info">
          <strong>Market data</strong>
          <span>{birRows} BIR zonal rows &middot; {listingCount} active {listingCount === '1' ? 'listing' : 'listings'}</span>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </a>
    </LazyMotion>
  );
}
