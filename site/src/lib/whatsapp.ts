/**
 * WhatsApp click-to-chat link. No data imports, so it is safe to use in both
 * server-rendered pages and browser scripts.
 */
/**
 * Sends a copy of a website form to the studio dashboard as a lead
 * (worker: POST /api/lead). Fire-and-forget: it survives the page changing
 * and never blocks the visitor.
 */
export function sendLead(form: string, data: FormData) {
  const copy = new FormData();
  data.forEach((v, k) => { if (typeof v === 'string') copy.append(k, v); });
  copy.set('_form', form);
  try {
    if (!navigator.sendBeacon?.('/api/lead', copy)) fetch('/api/lead', { method: 'POST', body: copy, keepalive: true }).catch(() => {});
  } catch { /* the WhatsApp step still runs */ }
}

export const waUrl = (number: string | number, text = '') =>
  `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
