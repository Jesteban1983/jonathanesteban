// === PRIVACY-RESPECTING EVENT TRACKING & CONVERSION METRICS (GA4) ===

function sendGAEvent(name, params = {}) {
  try {
    if (localStorage.getItem('cookie-consent') !== 'accepted') return;
    if (typeof window.gtag === 'function') {
      window.gtag('event', name, params);
    }
  } catch {}
}

export function initTracking() {
  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a, button');
    if (!link) return;

    const cta = link.getAttribute('data-track-cta');
    if (cta) {
      sendGAEvent('conversion_click', { event_category: 'CTA', event_label: cta });
    }

    if (link.tagName !== 'A') return;
    const href = link.getAttribute('href') || '';
    if (href.includes('wa.me/')) {
      sendGAEvent('generate_lead', { contact_method: 'whatsapp', link_location: window.location.pathname });
    } else if (href.startsWith('tel:')) {
      sendGAEvent('generate_lead', { contact_method: 'phone', link_location: window.location.pathname });
    } else if (href.startsWith('mailto:')) {
      sendGAEvent('generate_lead', { contact_method: 'email', link_location: window.location.pathname });
    } else if (href.endsWith('.pdf')) {
      sendGAEvent('file_download', { file_name: href.split('/').pop(), link_location: window.location.pathname });
    }
  });
}
