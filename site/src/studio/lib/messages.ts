// WhatsApp messages the dashboard prepares. Each builder returns plain text;
// `waLinkTo` turns it into a click-to-chat link for a phone number.
import { waUrl } from '../../lib/whatsapp';
import { fullLabel, timeLabel } from './bs';
import { crewByPerson, type CrewMember } from './crew';
import { npr } from './money';
import { ROLE_LABEL, type Role, type StudioEvent } from './types';

/** Nepali mobile "98XXXXXXXX" -> "97798XXXXXXXX"; other numbers keep their digits. */
export function waNumber(phone: string | null | undefined): string | null {
  const digits = (phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('9')) return `977${digits}`;
  return digits;
}

export const waLinkTo = (phone: string | null | undefined, text: string) => {
  const n = waNumber(phone);
  return n ? waUrl(n, text) : null;
};

const when = (e: StudioEvent) =>
  `📅 ${fullLabel(e.date)}\n⏰ ${e.call_time ? `Call time ${timeLabel(e.call_time)}` : 'Time to be confirmed'}${e.end_time ? `, until about ${timeLabel(e.end_time)}` : ''}`;
const where = (e: StudioEvent) => [e.venue && `📍 ${e.venue}`, e.map_url && `🗺️ ${e.map_url}`].filter(Boolean).join('\n');
const crewLine = (c: CrewMember) => `• ${c.name} (${c.roles.map((r) => ROLE_LABEL[r]).join(' + ')})${c.phone ? ` ${c.phone}` : ''}`;

interface BriefContext { title: string; client_name: string; client_phone: string | null; package?: string | null }

/** Full shoot brief for one crew member. */
export function crewBrief(e: StudioEvent, ctx: BriefContext, person: { name: string; person_id: number }, roles: Role[]) {
  const partners = crewByPerson(e.crew).filter((c) => c.person_id !== person.person_id);
  return [
    `Namaste ${person.name.split(' ')[0]} 🙏`,
    `Shoot brief from Vibeshots Nepal`,
    '',
    `🎬 ${ctx.title}: ${e.name}`,
    when(e),
    where(e),
    '',
    `Your role: ${roles.map((r) => ROLE_LABEL[r]).join(' + ')}`,
    partners.length ? `Shooting with:\n${partners.map(crewLine).join('\n')}` : 'You are the only crew on this event.',
    '',
    `Client: ${ctx.client_name}${ctx.client_phone ? `, ${ctx.client_phone}` : ''}`,
    ctx.package ? `Package: ${ctx.package}` : '',
    e.notes ? `Notes: ${e.notes}` : '',
    '',
    'Please reply to confirm. Thank you!',
  ].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Friendly payment reminder to the client, with what is paid and what is due. */
export function paymentReminder(b: { title: string; package?: string | null; client: { name: string } }, money: { price: number; paid: number; due: number }, howToPay: string) {
  return [
    `Namaste ${b.client.name} 🙏`,
    `A gentle reminder from Vibeshots Nepal about ${b.title}${b.package ? ` (${b.package} package)` : ''}:`,
    `Total: ${npr(money.price)}\nPaid so far: ${npr(money.paid)}\nDue now: ${npr(money.due)}`,
    `${howToPay} Please share a screenshot once paid.`,
    'Thank you!\n— Team Vibeshots',
  ].join('\n\n');
}

/** "Your photos are ready" to the client, with the delivery link when there is one. */
export function deliveryReady(d: { title: string; link: string | null }, b: { title: string; client_name: string }) {
  return [
    `Namaste ${b.client_name} 🙏`,
    `Good news from Vibeshots Nepal! Ready for you: ${d.title} · ${b.title}`,
    d.link ? `View and download here:\n${d.link}` : '',
    'We hope you love them! If you have a minute, a Google review means the world to our small team.',
    'Thank you!\n— Team Vibeshots',
  ].filter(Boolean).join('\n\n');
}

/** First reply to a new lead: thanks, the dates they asked about, and an offer to talk. */
export function leadReply(l: { name: string | null; events: { name: string; text: string | null }[] }, free: boolean | null) {
  const dates = l.events.filter((e) => e.text).map((e) => `• ${e.name}: ${e.text}`).join('\n');
  return [
    `Namaste${l.name ? ` ${l.name.split(/\s|&/)[0]}` : ''} 🙏`,
    'Thank you for reaching out to Vibeshots Nepal!',
    dates ? `You asked about:\n${dates}` : '',
    free === true ? 'Good news: we are free on your date. Shall we hold it for you?'
      : free === false ? 'We already have a shoot on that date, but let us check how we can still cover you.' : '',
    'Could we have a quick call to understand your plans? We can then share the right package and price.',
    '— Team Vibeshots',
  ].filter(Boolean).join('\n\n');
}

/** Booking confirmation to the client, listing every event. */
export function clientConfirmation(b: { title: string; client: { name: string }; events: StudioEvent[]; package?: string | null }) {
  const events = [...b.events].sort((x, y) => x.date.localeCompare(y.date));
  const eventBlocks = events.map((e) => [
    `✨ ${e.name}`,
    when(e),
    where(e),
    e.crew.length ? `Team: ${crewByPerson(e.crew).map((c) => c.name).join(', ')}` : '',
  ].filter(Boolean).join('\n'));
  return [
    `Namaste ${b.client.name} 🙏`,
    `Thank you for booking Vibeshots Nepal${b.package ? ` (${b.package} package)` : ''}. Here are your confirmed dates:`,
    eventBlocks.join('\n\n'),
    'If anything changes, just message us here. We look forward to it!\n— Team Vibeshots',
  ].join('\n\n');
}
