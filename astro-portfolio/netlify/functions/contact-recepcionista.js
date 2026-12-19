// ═══════════════════════════════════════════════════════════════════════
// contact-recepcionista.js — Fase 1 · Recepcionista AI (jonathanesteban.dev)
// ───────────────────────────────────────────────────────────────────────
// Punto de entrada de formularios de contacto Y lead magnets.
// Notifica por Resend a contacto@jonathanesteban.dev y sincroniza con
// Google Sheets/Forms y el webhook de n8n:
//  • Honeypot anti-bots (server-side, re-verificación)
//  • Rate-limit persistente (Netlify Blobs) — 3 envíos / 5 min por IP
//  • Validación de campos requeridos según el tipo de formulario
//  • POST al webhook n8n con secreto compartido en header (nunca en el body)
//
// Tipos de formulario detectados automáticamente:
//   - Contacto normal: requiere name, email, message → n8n WEBHOOK_LEADS_URL
//   - Lead magnet:    requiere name, email (sin message) → n8n LM_WEBHOOK_URL
//
// El cliente reintenta con urlencoded si el JSON falla, y en desarrollo
// local simula éxito para poder probar el flujo sin credenciales.
//
// Variables de entorno (Netlify UI o `netlify dev` con .env en astro-portfolio/):
//   N8N_WEBHOOK_LEADS_URL   → https://n8n.jonathanesteban.dev/webhook/recepcionista-leads
//   N8N_WEBHOOK_LMMAGNETS_URL → https://n8n.jonathanesteban.dev/webhook/leadmagnet-delivery
//   N8N_WEBHOOK_SECRET      → secreto compartido (mismo valor en n8n)
// ═══════════════════════════════════════════════════════════════════════

const WEBHOOK_URL = process.env.N8N_WEBHOOK_LEADS_URL || '';
const LM_WEBHOOK_URL = process.env.N8N_WEBHOOK_LMMAGNETS_URL || '';
const WEBHOOK_SECRET = process.env.N8N_WEBHOOK_SECRET || '';

// Google Sheets (Google Apps Script Webhook - Ilimitado y recomendado)
const GOOGLE_SHEET_WEBHOOK_URL = process.env.GOOGLE_SHEET_WEBHOOK_URL || '';
const GOOGLE_SHEET_SECRET = process.env.GOOGLE_SHEET_SECRET || '';

// Google Forms (Headless direct POST - Ilimitado alternativo)
const GOOGLE_FORM_ACTION_URL = process.env.GOOGLE_FORM_ACTION_URL || '';
const GOOGLE_FORM_ENTRY_NAME = process.env.GOOGLE_FORM_ENTRY_NAME || '';
const GOOGLE_FORM_ENTRY_EMAIL = process.env.GOOGLE_FORM_ENTRY_EMAIL || '';
const GOOGLE_FORM_ENTRY_SUBJECT = process.env.GOOGLE_FORM_ENTRY_SUBJECT || '';
const GOOGLE_FORM_ENTRY_MESSAGE = process.env.GOOGLE_FORM_ENTRY_MESSAGE || '';
const GOOGLE_FORM_ENTRY_WHATSAPP = process.env.GOOGLE_FORM_ENTRY_WHATSAPP || '';

// Ventana de rate-limit (ms) y máx de envíos por IP dentro de la ventana.
const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutos
const RATE_MAX = 3;                  // 3 envíos por IP

// Mapeo de slugs leadmag → nombre legible del recurso (para n8n y Resend)
const LEADMAGNET_MAP = {
  'guia-ciberseguridad-pymes':    { title: 'Auditoría Rápida de Ciberseguridad para PyMEs',     file: 'guia-ciberseguridad-pymes.pdf' },
  'kit-automatizacion-ia':        { title: 'Kit de Automatización IA',                          file: 'kit-automatizacion-ia.pdf' },
  'checklist-devops':             { title: 'Checklist de Optimización DevOps',                  file: 'checklist-devops.pdf' },
  'plan-continuidad-it':          { title: 'Plan de Continuidad del Negocio IT',                file: 'plan-continuidad-it.pdf' },
  'guia-seguridad-web':           { title: 'Guía de Seguridad Web y Redes',                     file: 'guia-seguridad-web.pdf' },
  'tendencias-tech-2025':         { title: 'Tendencias Tecnológicas 2025',                      file: 'tendencias-tech-2025.pdf' },
  'checklist-automatizaciones-ia':{ title: '7 Automatizaciones IA para tu Departamento IT',     file: 'checklist-automatizaciones-ia.pdf' },
};

// ── Netlify Blobs (persistente entre invocaciones serverless) ──────────
// Netlify Functions resuelve `@netlify/blobs` desde el runtime; no hace
// falta instalarlo. Si no está disponible, caemos a un rate-limit en
// memoria (mejor que nada, pero no compartido entre invocaciones).
let blobsAvailable = null;

async function getBlobStore() {
  if (blobsAvailable !== null) return blobsAvailable;
  try {
    const { getStore } = await import('@netlify/blobs');
    blobsAvailable = getStore('recepcionista');
  } catch (err) {
    blobsAvailable = false;
  }
  return blobsAvailable;
}

function clientIp(event) {
  const fwd = event.headers['x-nf-client-connection-ip']
    || event.headers['x-forwarded-for']
    || '';
  return (fwd.split(',')[0] || 'unknown').trim().slice(0, 64);
}

// ── Rate limit ─────────────────────────────────────────────────────────
async function checkRateLimit(ip) {
  const key = `rate-${ip}`;
  const now = Date.now();
  const store = await getBlobStore();

  if (store) {
    const raw = await store.get(key, { type: 'json' }).catch(() => null);
    const rec = raw && raw.windowStart && now - raw.windowStart < RATE_WINDOW_MS
      ? raw
      : { windowStart: now, count: 0 };
    rec.count += 1;
    await store.setJSON(key, rec, { ttl: RATE_WINDOW_MS / 1000 }).catch(() => {});
    return { allowed: rec.count <= RATE_MAX, retryAfterSeconds: Math.ceil((rec.windowStart + RATE_WINDOW_MS - now) / 1000) };
  }

  // Fallback en memoria (no compartido entre instancias)
  globalThis.__rateMap = globalThis.__rateMap || new Map();
  const rec = globalThis.__rateMap.get(key);
  const fresh = rec && now - rec.windowStart < RATE_WINDOW_MS ? rec : { windowStart: now, count: 0 };
  fresh.count += 1;
  globalThis.__rateMap.set(key, fresh);
  return { allowed: fresh.count <= RATE_MAX, retryAfterSeconds: Math.ceil((fresh.windowStart + RATE_WINDOW_MS - now) / 1000) };
}

function parseBody(event) {
  let raw = event.body || '';
  if (event.isBase64Encoded) {
    try {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    } catch {}
  }
  const ct = (event.headers['content-type'] || '').toLowerCase();
  try {
    if (ct.includes('application/json')) return JSON.parse(raw);
    if (ct.includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(raw));
    }
    // Si viene como multipart/form-data
    if (ct.includes('multipart/form-data') || raw.includes('Content-Disposition: form-data')) {
      const result = {};
      const matches = raw.matchAll(/name="([^"]+)"\r?\n\r?\n([\s\S]*?)\r?\n--/g);
      for (const match of matches) {
        result[match[1]] = match[2].trim();
      }
      if (Object.keys(result).length > 0) return result;
    }
    try { return JSON.parse(raw); } catch { /* siguiente intento */ }
    return Object.fromEntries(new URLSearchParams(raw));
  } catch (err) {
    return {};
  }
}

const MAX_BODY_BYTES = 32 * 1024; // 32 KB máx. por petición anti-flood

function jsonOk(obj) {
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(obj),
  };
}

function jsonBad(status, msg) {
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify({ ok: false, error: msg }),
  };
}

export const handler = async (event) => {
  // 1) Solo POST + límite de tamaño de payload
  if (event.httpMethod !== 'POST') {
    return jsonBad(405, 'Method Not Allowed');
  }
  if (Buffer.byteLength(event.body || '', 'utf8') > MAX_BODY_BYTES) {
    return jsonBad(413, 'Payload demasiado grande');
  }

  // 2) Honeypot: si un bot rellenó los campos ocultos, fingimos éxito y
  //    NO reenviamos nada. Silencioso para no educar a los bots.
  const body = parseBody(event);
  const gotcha = String(body._gotcha || '').trim();
  const companySite = String(body.company_site || '').trim();
  if (gotcha !== '' || companySite !== '') {
    return jsonOk({ ok: true, honeypot: true });
  }

  // 3) Rate-limit por IP
  const ip = clientIp(event);
  const rate = await checkRateLimit(ip);
  if (!rate.allowed) {
    return {
      statusCode: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(rate.retryAfterSeconds),
      },
      body: JSON.stringify({ ok: false, error: 'Demasiados envíos. Inténtalo en unos minutos.' }),
    };
  }

  // 4) Detectar tipo: ¿lead magnet o formulario de contacto?
  const leadmag = String(body.leadmag || '').trim();
  const isLeadMagnet = !!leadmag && !!LEADMAGNET_MAP[leadmag];

  if (isLeadMagnet) {
    // Validación para lead magnets: solo name + email + consent
    if (!String(body.name || '').trim() || !String(body.email || '').trim()) {
      return jsonBad(400, 'Faltan campos obligatorios: nombre y correo electrónico.');
    }
  } else {
    // Validación para contacto normal: name + email + message
    for (const field of ['name', 'email', 'message']) {
      if (!String(body[field] || '').trim()) {
        return jsonBad(400, `Falta el campo: ${field}`);
      }
    }
  }

  const email = String(body.email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonBad(400, 'Correo electrónico no válido');
  }

  const name = String(body.name).trim();
  const message = String(body.message || '').trim();
  if (!isLeadMagnet && message.length > 4000) {
    return jsonBad(400, 'Mensaje demasiado largo (máx. 4000 caracteres)');
  }

  // 5) Construcción del payload según el tipo
  let payload;
  if (isLeadMagnet) {
    const lmInfo = LEADMAGNET_MAP[leadmag];
    payload = {
      source: 'lead-magnet',
      leadmag,
      resourceTitle: lmInfo.title,
      resourceFile: lmInfo.file,
      submittedAt: new Date().toISOString(),
      name,
      email,
      company: String(body.company || '').trim(),
      ip,
    };
  } else {
    payload = {
      source: 'web-form',
      submittedAt: new Date().toISOString(),
      name,
      email,
      subject: String(body.subject || '').trim(),
      message,
      consentWhatsapp: body.consentWhatsapp === 'on' || body.consentWhatsapp === true || body.consentWhatsapp === 'true',
      ip,
    };
  }

  // Registrar trazabilidad mínima sin volcar PII ni secretos en logs de Netlify
  console.log('[RECEPCIONISTA] Lead recibido:', JSON.stringify({
    source: payload.source,
    submittedAt: payload.submittedAt,
    hasEmail: Boolean(payload.email),
    hasSubject: Boolean(payload.subject),
  }));

  // 6) Guardar en Netlify Blobs si está disponible (persistencia serverless)
  try {
    const store = await getBlobStore();
    if (store) {
      const leadId = `lead-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await store.setJSON(leadId, payload);
    }
  } catch (blobErr) {
    console.warn('[recepcionista] Netlify Blobs aviso:', blobErr.message);
  }

  // 7) Notificación por email si hay RESEND_API_KEY configurada
  if (process.env.RESEND_API_KEY) {
    try {
      const envOwnerEmail = String(process.env.OWNER_EMAIL || '').trim();
      const ownerEmail = /@jonathanesteban\.dev$/i.test(envOwnerEmail)
        ? envOwnerEmail
        : 'contacto@jonathanesteban.dev';
      const fromEmail = String(process.env.RESEND_FROM_EMAIL || '').trim()
        || 'Jonathan Esteban · jonathanesteban.dev <contacto@jonathanesteban.dev>';
      const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[ch]));
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [ownerEmail],
          reply_to: email,
          subject: `[Nuevo Contacto Web] ${String(payload.subject || 'Incidencia').replace(/[\r\n]+/g, ' ')} - ${payload.name}`,
          html: `
            <h2>Nuevo mensaje desde jonathanesteban.dev</h2>
            <p><strong>Nombre:</strong> ${escHtml(payload.name)}</p>
            <p><strong>Email:</strong> ${escHtml(payload.email)}</p>
            <p><strong>Asunto:</strong> ${escHtml(payload.subject || 'Sin especificar')}</p>
            <p><strong>WhatsApp consent:</strong> ${payload.consentWhatsapp ? 'Sí' : 'No'}</p>
            <p><strong>Mensaje:</strong></p>
            <blockquote style="background:#f4f4f4;padding:12px;border-left:4px solid #0052cc;">
              ${escHtml(payload.message).replace(/\n/g, '<br>')}
            </blockquote>
            <p><small>Fecha: ${escHtml(payload.submittedAt)} · IP: ${escHtml(payload.ip)}</small></p>
          `
        })
      });
    } catch (mailErr) {
      console.error('[recepcionista] Error enviando email con Resend:', mailErr?.message || 'unknown');
    }
  }

  // 8) Reenvío al webhook n8n correspondiente
  //    - Lead magnets → LM_WEBHOOK_URL (workflow simple de auto-delivery)
  //    - Contacto normal → WEBHOOK_URL (workflow del recepcionista IA)
  const n8nTarget = isLeadMagnet ? LM_WEBHOOK_URL : WEBHOOK_URL;

  if (n8nTarget) {
    try {
      const n8nRes = await fetch(n8nTarget, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-n8n-secret': WEBHOOK_SECRET,
        },
        body: JSON.stringify(payload),
      });

      if (!n8nRes.ok) {
        console.warn(`[recepcionista] n8n (${isLeadMagnet ? 'leadmagnet' : 'contacto'}) respondió status`, n8nRes.status);
      }
    } catch (err) {
      console.error(`[recepcionista] error llamando a n8n (${isLeadMagnet ? 'leadmagnet' : 'contacto'}):`, err.message);
    }
  }

  // 9) Reenvío a Google Sheets vía Apps Script (opción recomendada sin límites)
  if (GOOGLE_SHEET_WEBHOOK_URL) {
    try {
      const gRes = await fetch(GOOGLE_SHEET_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: GOOGLE_SHEET_SECRET,
          ...payload,
        }),
        redirect: 'follow',
      });
      const gText = await gRes.text().catch(() => '');
      console.log('[recepcionista] Google Sheets status:', gRes.status, 'ok:', gRes.ok);
    } catch (gErr) {
      console.error('[recepcionista] Error enviando a Google Sheets:', gErr.message);
    }
  } else {
    console.warn('[recepcionista] AVISO: GOOGLE_SHEET_WEBHOOK_URL no está configurada en las variables de Netlify Functions');
  }

  // 10) Reenvío a Google Form (Headless FormResponse si está configurado)
  if (GOOGLE_FORM_ACTION_URL) {
    try {
      const gFormParams = new URLSearchParams();
      if (GOOGLE_FORM_ENTRY_NAME) gFormParams.append(GOOGLE_FORM_ENTRY_NAME, payload.name);
      if (GOOGLE_FORM_ENTRY_EMAIL) gFormParams.append(GOOGLE_FORM_ENTRY_EMAIL, payload.email);
      if (GOOGLE_FORM_ENTRY_SUBJECT) gFormParams.append(GOOGLE_FORM_ENTRY_SUBJECT, payload.subject);
      if (GOOGLE_FORM_ENTRY_MESSAGE) gFormParams.append(GOOGLE_FORM_ENTRY_MESSAGE, payload.message);
      if (GOOGLE_FORM_ENTRY_WHATSAPP) gFormParams.append(GOOGLE_FORM_ENTRY_WHATSAPP, payload.consentWhatsapp ? 'Sí' : 'No');

      await fetch(GOOGLE_FORM_ACTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: gFormParams.toString(),
      });
      console.log('[recepcionista] Lead sincronizado con Google Form');
    } catch (gfErr) {
      console.error('[recepcionista] Error enviando a Google Form:', gfErr.message);
    }
  }

  // Confirmar éxito para que el cliente redirija a /gracias/
  return jsonOk({ ok: true });
};