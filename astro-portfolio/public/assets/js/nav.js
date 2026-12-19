// === HEADER NAVIGATION & MOBILE DRAWER ===

export function initNav() {
  const hamburgerBtn = document.getElementById('hamburger');
  const mobileNav = document.getElementById('mobileNav');
  const navHeader = document.querySelector('.nav-header');
  const desktopQuery = window.matchMedia('(min-width: 1100px)');

  const setMenuState = (open, restoreFocus = true) => {
    if (!hamburgerBtn || !mobileNav) return;
    mobileNav.classList.toggle('open', open);
    mobileNav.hidden = !open;
    hamburgerBtn.classList.toggle('open', open);
    hamburgerBtn.setAttribute('aria-expanded', String(open));
    hamburgerBtn.setAttribute('aria-label', open ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
    document.documentElement.classList.toggle('nav-open', open);

    if (open) {
      const firstLink = mobileNav.querySelector('a');
      if (firstLink) firstLink.focus();
    } else if (restoreFocus) {
      hamburgerBtn.focus();
    }
  };

  if (hamburgerBtn && mobileNav) {
    if (!mobileNav.id) mobileNav.id = 'mobileNav';
    hamburgerBtn.setAttribute('aria-controls', mobileNav.id);

    hamburgerBtn.addEventListener('click', () => {
      setMenuState(!mobileNav.classList.contains('open'));
    });

    mobileNav.addEventListener('click', (e) => {
      if (e.target.closest('a')) setMenuState(false, false);
    });

    window.addEventListener('pageshow', (event) => {
      if (event.persisted && mobileNav.classList.contains('open')) setMenuState(false, false);
    });

    document.addEventListener('keydown', (event) => {
      if (!mobileNav.classList.contains('open')) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuState(false);
        return;
      }

      if (event.key === 'Tab') {
        const focusables = [
          hamburgerBtn,
          ...mobileNav.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
        ];
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !focusables.includes(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    const syncViewportState = () => {
      if (desktopQuery.matches && mobileNav.classList.contains('open')) {
        setMenuState(false, false);
        return;
      }
      if (mobileNav.classList.contains('open')) {
        mobileNav.scrollTop = 0;
      }
    };
    if (typeof desktopQuery.addEventListener === 'function') {
      desktopQuery.addEventListener('change', syncViewportState);
    } else if (typeof desktopQuery.addListener === 'function') {
      desktopQuery.addListener(syncViewportState);
    }
    window.addEventListener('resize', syncViewportState, { passive: true });
    window.addEventListener('orientationchange', syncViewportState, { passive: true });
    if (window.screen?.orientation && typeof window.screen.orientation.addEventListener === 'function') {
      window.screen.orientation.addEventListener('change', syncViewportState);
    }
  }

  // Active Link Highlighting based on current location
  const currentPath = window.location.pathname;
  document.querySelectorAll('.nav-links a, .nav-mobile a').forEach((link) => {
    const linkPath = link.getAttribute('href');
    if (!linkPath || linkPath.startsWith('/#') || linkPath.endsWith('.pdf')) return;
    if (currentPath === linkPath || (linkPath !== '/' && currentPath.startsWith(linkPath))) {
      link.classList.add('active');
      link.setAttribute('aria-current', 'page');
    }
  });

  // Scroll Header Effect
  window.addEventListener('scroll', () => {
    navHeader?.classList.toggle('scrolled', window.scrollY > 20);
  }, { passive: true });
}
