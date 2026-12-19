// === BOOTSTRAP & MAIN INITIALIZATION MODULE ===

import { initTheme } from './theme.js';
import { initNav } from './nav.js';
import { initContactForm } from './form.js';
import { initTracking } from './tracking.js';

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNav();
  initContactForm();
  initTracking();

  // Scroll Animations Observer: elementos ya en viewport se muestran de inmediato para evitar destellos
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.05, rootMargin: '0px 0px 40px 0px' });

  const revealVisibleFadeIns = () => {
    document.querySelectorAll('.fade-in:not(.visible)').forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        el.classList.add('visible');
        observer.unobserve(el);
      }
    });
  };

  document.querySelectorAll('.fade-in').forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      el.classList.add('visible');
    } else {
      observer.observe(el);
    }
  });

  window.addEventListener('orientationchange', () => requestAnimationFrame(revealVisibleFadeIns), { passive: true });
  window.addEventListener('resize', revealVisibleFadeIns, { passive: true });

  // === DYNAMIC YEARS CALCULATOR ===
  // Elementos con data-experience="YYYY" muestran el nº de años transcurridos
  // desde ese año (se actualiza automáticamente cada año).
  // Ej.: data-experience="2007" → new Date().getFullYear() - 2007
  document.querySelectorAll('[data-experience]').forEach(el => {
    const startYear = parseInt(el.getAttribute('data-experience'), 10);
    if (!isNaN(startYear)) {
      const años = new Date().getFullYear() - startYear;
      const suffix = el.getAttribute('data-experience-suffix') || '';
      el.textContent = `${años}${suffix}`;
    }
  });

  // === COOKIE CONSENT BANNER (RGPD / Consent Mode v2) ===
  function showCookieBanner() {
    if (document.querySelector('.cookie-banner')) return;

    const banner = document.createElement('div');
    banner.className = 'cookie-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Aviso de cookies');
    banner.innerHTML = `
      <p>Usamos almacenamiento técnico y, solo si aceptas, <strong>Google Analytics 4</strong> para medir visitas. Consulta la <a href="/legal/cookies/">Política de Cookies</a> y <a href="/privacy-policy/">Privacidad</a>.</p>
      <div class="cookie-banner-actions">
        <button type="button" class="btn-secondary" id="cookie-decline">Rechazar</button>
        <button type="button" class="btn-primary" id="cookie-accept">Aceptar cookies</button>
      </div>
    `;
    document.body.appendChild(banner);
    requestAnimationFrame(() => banner.classList.add('visible'));

    document.getElementById('cookie-accept').addEventListener('click', () => {
      localStorage.setItem('cookie-consent', 'accepted');
      if (typeof window.__enableGA4 === 'function') window.__enableGA4();
      banner.classList.remove('visible');
      setTimeout(() => banner.remove(), 300);
    });

    document.getElementById('cookie-decline').addEventListener('click', () => {
      localStorage.setItem('cookie-consent', 'declined');
      if (typeof window.gtag === 'function') {
        window.gtag('consent', 'update', { analytics_storage: 'denied' });
      }
      banner.classList.remove('visible');
      setTimeout(() => banner.remove(), 300);
    });
  }

  function initCookieBanner() {
    const hasConsent = localStorage.getItem('cookie-consent');
    if (!hasConsent) showCookieBanner();

    document.querySelectorAll('[data-reset-cookies]').forEach((btn) => {
      btn.addEventListener('click', () => {
        localStorage.removeItem('cookie-consent');
        if (typeof window.gtag === 'function') {
          window.gtag('consent', 'update', { analytics_storage: 'denied' });
        }
        showCookieBanner();
      });
    });
  }
  initCookieBanner();

  // === WHATSAPP FLOATING BUTTON ===
  const waBtn = document.createElement('a');
  waBtn.className = 'whatsapp-float';
  waBtn.href = 'https://wa.me/34614739345';
  waBtn.target = '_blank';
  waBtn.rel = 'noopener noreferrer';
  waBtn.setAttribute('aria-label', 'Contactar por WhatsApp');
  waBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>';
  document.body.appendChild(waBtn);
});
