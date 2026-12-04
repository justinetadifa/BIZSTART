(() => {
  const action = document.querySelector('[data-auth-arrival] [data-welcome-cta]');
  if (!action) return;

  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    action.click();
  });
})();
