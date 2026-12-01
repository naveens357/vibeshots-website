// Per-event pay by booking type. Each person can have a rate for weddings,
// pre-weddings and commercial shoots; `event_rate` is their default for
// anything without its own rate. Shared by the Worker (fills the crew fee)
// and the dashboard (shows what will be filled in).

export const BOOKING_KINDS = ['wedding', 'prewedding', 'commercial', 'other'] as const;
export type BookingKindKey = (typeof BOOKING_KINDS)[number];

/** Booking types that get their own rate; "other" uses the default rate. */
export const RATE_KINDS = ['wedding', 'prewedding', 'commercial'] as const;
export type RateKind = (typeof RATE_KINDS)[number];
export type KindRates = Partial<Record<RateKind, number>>;

interface Payable { pay_type?: string | null; event_rate?: number | null; kind_rates?: KindRates | null }

/** The fee a person gets for one event of a booking type, or null (salary only, or no rate set). */
export function rateFor(p: Payable, kind: string): number | null {
  if (p.pay_type === 'salary') return null;
  const own = (p.kind_rates ?? {})[kind as RateKind];
  return own ?? p.event_rate ?? null;
}
