// Leads: inquiries from the website forms (wedding inquiry, commercial brief,
// "check your date") and ones the team adds by hand. Status goes
// New → Quoted → Booked or Lost; "Booked" creates the client, booking and events.
import { all, first, mustFind, run } from '../db';
import { HttpError } from '../http';
import * as v from '../validate';
import { parseDateText } from '../../../src/studio/lib/parse-date';
import { createBooking, KINDS } from './bookings';

export const LEAD_STATUSES = ['new', 'quoted', 'booked', 'lost'] as const;
export const LEAD_FORMS = ['wedding', 'commercial', 'check', 'manual'] as const;
type Form = (typeof LEAD_FORMS)[number];

export interface LeadEvent { name: string; text: string | null; date: string | null }

type Row = {
  id: number; form: Form; name: string | null; phone: string | null; email: string | null; reply_via: string | null;
  heard_from: string | null; package: string | null; budget: string | null; venue: string | null; message: string | null;
  events: string; event_date: string | null; details: string; status: string; quote: number | null; follow_up: string | null;
  lost_reason: string | null; notes: string | null; booking_id: number | null; created_at: string; updated_at: string;
};

const toLead = ({ ip_hash: _ip, ...r }: Row & { ip_hash?: string }) => ({
  ...r,
  events: JSON.parse(r.events) as LeadEvent[],
  details: JSON.parse(r.details) as Record<string, string>,
});

export const listLeads = async (db: D1Database) =>
  (await all<Row>(db, 'SELECT * FROM leads ORDER BY created_at DESC, id DESC')).map(toLead);

export const getLead = async (db: D1Database, id: number) => toLead(await mustFind<Row>(db, 'SELECT * FROM leads WHERE id = ?', id));

/** First requested date, for sorting and the availability check. */
const firstDate = (events: LeadEvent[]) => events.map((e) => e.date).filter(Boolean).sort()[0] ?? null;

/* ---------- from the website ---------- */

const clip = (s: unknown, max = 500) => (typeof s === 'string' ? s.trim().slice(0, max) : '') || null;

/** Website form name -> lead form. */
const FORM_OF: Record<string, Form> = { 'wedding-inquiry': 'wedding', 'commercial-brief': 'commercial', check: 'check' };

/** Turns a website form (FormData) into a lead row. Fields are those of contact.astro, CommercialBrief.astro and Overlays.astro. */
export function leadFromForm(data: FormData) {
  const fields: Record<string, string[]> = {};
  data.forEach((value, key) => {
    if (typeof value !== 'string' || ['access_key', 'subject', 'website', '_form'].includes(key)) return;
    const val = value.trim().slice(0, 2000);
    if (val) (fields[key] ??= []).push(val);
  });
  const one = (k: string) => fields[k]?.[0] ?? null;
  const form = FORM_OF[String(data.get('_form') || '')];
  if (!form) throw new HttpError(400, 'Unknown form.');

  const events: LeadEvent[] = [];
  if (form === 'wedding') {
    // Ticked events, plus any event that has a date typed in.
    // Same key as contact.astro: "Haldi / Mehendi" -> date-haldi-mehendi
    const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-');
    const labels = new Map((fields.events ?? []).map((e) => [keyOf(e), e]));
    for (const k of Object.keys(fields)) {
      if (k.startsWith('date-') && !labels.has(k.slice(5))) labels.set(k.slice(5), k.slice(5).replace(/-/g, ' '));
    }
    for (const [key, label] of labels) {
      const text = one(`date-${key}`);
      events.push({ name: label, text, date: parseDateText(text, one(`cal-${key}`)) });
    }
  } else if (form === 'commercial' && one('dates')) {
    events.push({ name: 'Shoot', text: one('dates'), date: parseDateText(one('dates')) });
  } else if (form === 'check') {
    events.push({ name: 'Wedding', text: one('date'), date: parseDateText(one('date')) });
  }

  const phone = [one('country-code'), one('phone')].filter(Boolean).join(' ').replace(/^\+977\s+/, '') || null;
  const name = form === 'wedding' && one('partner') ? `${one('name')} & ${one('partner')}` : one('name');
  const message = form === 'commercial'
    ? [one('brief'), one('usage') && `Usage: ${one('usage')}`].filter(Boolean).join('\n\n') || null
    : one('message');

  return {
    form,
    name: clip(name, 150),
    phone: clip(phone, 40),
    email: clip(one('email'), 200),
    reply_via: clip(one('reply-via'), 30),
    heard_from: clip(one('source'), 60),
    package: clip(one('package')?.replace(/^not sure( yet)?$/i, '') ?? (form === 'commercial' ? [one('type'), one('sector')].filter(Boolean).join(' · ') : null), 100),
    budget: clip(one('budget'), 60),
    venue: clip(one('venue') ?? one('city') ?? one('company'), 300),
    message: clip(message, 4000),
    events: events.slice(0, 12),
    details: Object.fromEntries(Object.entries(fields).map(([k, vals]) => [k, vals.join(', ')])),
  };
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Saves a website inquiry. A visitor (by hashed IP, never stored in the clear)
 * can send at most 8 per hour; extra ones are quietly dropped.
 */
export async function saveWebsiteLead(db: D1Database, data: FormData, ip: string, salt: string) {
  const lead = leadFromForm(data);
  if (!lead.name && !lead.phone && !lead.email && !lead.events.some((e) => e.text)) return { ok: true };
  const ipHash = await sha256(`${salt}|${ip}|leads`); // salted, so the hash cannot be turned back into the IP
  const recent = await first<{ n: number }>(db,
    "SELECT COUNT(*) AS n FROM leads WHERE ip_hash = ? AND created_at > datetime('now', '-1 hour')", ipHash);
  if ((recent?.n ?? 0) >= 8) return { ok: true };
  await run(db,
    `INSERT INTO leads (form, name, phone, email, reply_via, heard_from, package, budget, venue, message, events, event_date, details, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    lead.form, lead.name, lead.phone, lead.email, lead.reply_via, lead.heard_from, lead.package, lead.budget, lead.venue,
    lead.message, JSON.stringify(lead.events), firstDate(lead.events), JSON.stringify(lead.details), ipHash);
  return { ok: true };
}

/* ---------- in the dashboard (owners) ---------- */

function parseEvents(body: Record<string, unknown>): LeadEvent[] {
  if (body.events === undefined) return [];
  if (!Array.isArray(body.events) || body.events.length > 12) throw new HttpError(400, 'events: must be a list (at most 12)');
  return body.events.map((e: Record<string, unknown>) => ({
    name: v.str(e, 'name', { required: true, max: 100 })!,
    text: v.str(e, 'text', { max: 100 }),
    date: v.date(e, 'date'),
  }));
}

function parse(body: Record<string, unknown>) {
  const status = v.oneOf(body, 'status', LEAD_STATUSES, 'new');
  return {
    name: v.str(body, 'name', { required: true, max: 150 })!,
    phone: v.str(body, 'phone', { max: 40 }),
    email: v.email(body, 'email'),
    reply_via: v.str(body, 'reply_via', { max: 30 }),
    heard_from: v.str(body, 'heard_from', { max: 60 }),
    package: v.str(body, 'package', { max: 100 }),
    budget: v.str(body, 'budget', { max: 60 }),
    venue: v.str(body, 'venue', { max: 300 }),
    message: v.str(body, 'message', { max: 4000 }),
    events: parseEvents(body),
    status: status === 'booked' ? 'quoted' : status, // only "Create booking" makes a lead booked
    quote: v.int(body, 'quote'),
    follow_up: v.date(body, 'follow_up'),
    lost_reason: v.str(body, 'lost_reason', { max: 300 }),
    notes: v.str(body, 'notes', { max: 4000 }),
  };
}

/** A lead the team adds by hand (phone call, Instagram DM…). */
export async function createLead(db: D1Database, body: Record<string, unknown>) {
  const l = parse(body);
  const res = await run(db,
    `INSERT INTO leads (form, name, phone, email, reply_via, heard_from, package, budget, venue, message, events, event_date, status, quote, follow_up, lost_reason, notes)
     VALUES ('manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    l.name, l.phone, l.email, l.reply_via, l.heard_from, l.package, l.budget, l.venue, l.message,
    JSON.stringify(l.events), firstDate(l.events), l.status, l.quote, l.follow_up, l.lost_reason, l.notes);
  return getLead(db, Number(res.meta.last_row_id));
}

export async function updateLead(db: D1Database, id: number, body: Record<string, unknown>) {
  const cur = await getLead(db, id);
  const l = parse(body);
  // A booked lead stays booked while its booking exists.
  const status = cur.status === 'booked' && cur.booking_id && l.status !== 'lost' ? 'booked' : l.status;
  await run(db,
    `UPDATE leads SET name = ?, phone = ?, email = ?, reply_via = ?, heard_from = ?, package = ?, budget = ?, venue = ?, message = ?,
       events = ?, event_date = ?, status = ?, quote = ?, follow_up = ?, lost_reason = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`,
    l.name, l.phone, l.email, l.reply_via, l.heard_from, l.package, l.budget, l.venue, l.message,
    JSON.stringify(l.events), firstDate(l.events), status, l.quote, l.follow_up, l.lost_reason, l.notes, id);
  return getLead(db, id);
}

export async function deleteLead(db: D1Database, id: number) {
  await getLead(db, id);
  await run(db, 'DELETE FROM leads WHERE id = ?', id);
}

/**
 * "Create booking": adds the client, a booking and its events from the lead,
 * then marks the lead booked. Returns the new booking.
 */
export async function convertLead(db: D1Database, id: number, body: Record<string, unknown>) {
  const lead = await getLead(db, id);
  if (lead.booking_id) throw new HttpError(400, 'This lead already has a booking.');
  const events = parseEvents(body).filter((e) => e.date);
  const kind = v.oneOf(body, 'kind', KINDS, lead.form === 'commercial' ? 'commercial' : 'wedding');
  const booking = await createBooking(db, {
    title: body.title || lead.name,
    kind,
    package: body.package ?? lead.package,
    side: body.side || null,
    total_price: body.total_price ?? lead.quote,
    discount: body.discount ?? null,
    status: 'confirmed',
    notes: body.notes ?? lead.message,
    client: {
      name: lead.name || String(body.title || 'Client'),
      phone: lead.phone,
      email: lead.email && v.isEmail(lead.email) ? lead.email : null,
      address: null,
      source: lead.heard_from || (lead.form === 'manual' ? null : 'Website'),
    },
  });
  if (events.length) {
    await db.batch(events.map((e) => db.prepare('INSERT INTO events (booking_id, name, date) VALUES (?, ?, ?)').bind(booking.id, e.name, e.date)));
  }
  await run(db, "UPDATE leads SET status = 'booked', booking_id = ?, updated_at = datetime('now') WHERE id = ?", booking.id, id);
  return { booking_id: booking.id };
}
