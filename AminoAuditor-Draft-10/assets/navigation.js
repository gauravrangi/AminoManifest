// All destinations are ordinary links, including when JS is unavailable.
(() => {
  const menu = document.querySelector('.aa-more');
  if (!menu) return;
  const toggle = menu.querySelector('summary');
  function close(restore) {
    menu.open = false;
    if (restore) toggle.focus({preventScroll:true});
  }
  document.addEventListener('keydown', event => {
    if (menu.open && event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  });
  document.addEventListener('focusin', event => {
    if (menu.open && !menu.contains(event.target)) close(false);
  });
  document.addEventListener('click', event => {
    if (!menu.open) return;
    if (!menu.contains(event.target)) close(false);
    else if (event.target.closest('button,a')) close(true);
  }, true);
  window.addEventListener('pagehide', () => close(false));
})();
