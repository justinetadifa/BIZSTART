(() => {
  const arrival = document.querySelector('[data-auth-arrival]');
  if (!arrival) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const skip = arrival.querySelector('[data-arrival-skip]');
  let timer;
  function settle(fromSkip = false) {
    clearTimeout(timer);
    arrival.dataset.arrivalSettled = 'true';
    if (fromSkip) {
      const mascot = arrival.querySelector('[data-locus-mascot]');
      if (mascot) mascot.classList.remove('is-entering');
    }
    if (skip) {
      const focused = document.activeElement === skip;
      skip.hidden = true;
      if (focused) arrival.querySelector('.account-submit')?.focus({ preventScroll: true });
    }
  }
  if (reduced.matches) settle(false);
  else {
    if (skip) skip.hidden = false;
    timer = setTimeout(() => settle(false), 1850);
  }
  skip?.addEventListener('click', () => settle(true));
  reduced.addEventListener('change', () => { if (reduced.matches) settle(false); });
  addEventListener('pagehide', () => settle(false));
  addEventListener('pageshow', event => { if (event.persisted) settle(false); });
})();
