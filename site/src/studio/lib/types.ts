// Shapes returned by the studio API (worker/studio).
import type { KindRates } from './rates';
import type { Expense, Payment } from './finance';
export type { Expense, Payment };
export type Access = 'owner' | 'staff' | 'none';
export type Role = 'photographer' | 'cinematographer' | 'drone' | 'editor';
export const ROLES: Role[] = ['photographer', 'cinematographer', 'drone', 'editor'];
export const ROLE_LABEL: Record<Role, string> = { photographer: 'Photographer', cinematographer: 'Cinematographer', drone: 'Drone', editor: 'Editor' };

export interface Me { personId: number; name: string; email: string; access: 'owner' | 'staff' }

export interface Person {
  id: number; name: string; phone: string | null; email?: string | null; access?: Access; roles: Role[];
  pay_type?: 'salary' | 'per_event' | 'both'; monthly_salary?: number | null; event_rate?: number | null; kind_rates?: KindRates; salary_since?: string | null;
  active?: boolean; notes?: string | null;
}

export interface Client { id: number; name: string; phone: string | null; email: string | null; address: string | null; source: string | null; notes: string | null }

export interface Crew { event_id: number; person_id: number; role: Role; name: string; phone: string | null; fee?: number | null }

export interface StudioEvent {
  id: number; booking_id: number; name: string; date: string; call_time: string | null; end_time: string | null;
  venue: string | null; map_url: string | null; notes: string | null; crew: Crew[];
}

/** An event from the calendar endpoint: includes its booking and client. */
export interface CalendarEvent extends StudioEvent {
  title: string; kind: string; status: string; package: string | null; client_name: string; client_phone: string | null;
}

export type BookingKind = 'wedding' | 'prewedding' | 'commercial' | 'other';
export type BookingStatus = 'tentative' | 'confirmed' | 'completed' | 'cancelled';

export interface BookingSummary {
  id: number; client_id: number; title: string; kind: BookingKind; package: string | null; side: string | null;
  total_price: number | null; discount: number | null; status: BookingStatus; notes: string | null;
  client_name: string; client_phone: string | null; first_date: string | null; last_date: string | null; event_count: number; paid: number;
}

export interface Booking extends Omit<BookingSummary, 'client_name' | 'client_phone' | 'first_date' | 'last_date' | 'event_count' | 'paid'> {
  client: Client; events: StudioEvent[]; payments: Payment[]; expenses: Expense[]; deliverables: Deliverable[];
}

export type DeliverableKind = 'photos' | 'film' | 'physical' | 'commercial';
export type DeliverableStatus = 'not_started' | 'editing' | 'client_review' | 'delivered';
export const DELIVERABLE_KIND_LABEL: Record<DeliverableKind, string> = { photos: 'Photos', film: 'Film', physical: 'Album & prints', commercial: 'Commercial' };
export const DELIVERABLE_STATUS_LABEL: Record<DeliverableStatus, string> = { not_started: 'Not started', editing: 'Editing', client_review: 'Client review', delivered: 'Delivered' };

export interface Deliverable {
  id: number; booking_id: number; kind: DeliverableKind; title: string; due_date: string | null; assignee_id: number | null;
  status: DeliverableStatus; delivered_on: string | null; link: string | null; notes: string | null;
  assignee_name: string | null; assignee_phone: string | null;
  booking_title: string; booking_kind: BookingKind; booking_status: BookingStatus; client_name: string; client_phone: string | null;
}

export type LeadStatus = 'new' | 'quoted' | 'booked' | 'lost';
export type LeadForm = 'wedding' | 'commercial' | 'check' | 'manual';
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = { new: 'New', quoted: 'Quoted', booked: 'Booked', lost: 'Lost' };
export const LEAD_FORM_LABEL: Record<LeadForm, string> = { wedding: 'Wedding inquiry', commercial: 'Commercial brief', check: 'Date check', manual: 'Added by hand' };
export interface LeadEvent { name: string; text: string | null; date: string | null }

export interface Lead {
  id: number; form: LeadForm; name: string | null; phone: string | null; email: string | null; reply_via: string | null;
  heard_from: string | null; package: string | null; budget: string | null; venue: string | null; message: string | null;
  events: LeadEvent[]; event_date: string | null; details: Record<string, string>; status: LeadStatus; quote: number | null;
  follow_up: string | null; lost_reason: string | null; notes: string | null; booking_id: number | null; created_at: string; updated_at: string;
}

export const METHOD_LABEL: Record<string, string> = { cash: 'Cash', esewa: 'eSewa', khalti: 'Khalti', fonepay: 'Fonepay QR', bank: 'Bank transfer', cheque: 'Cheque', other: 'Other' };
export const CATEGORY_LABEL: Record<string, string> = {
  travel: 'Travel', food: 'Food', hotel: 'Hotel', permit: 'Permit (drone etc.)', printing: 'Album & printing', storage: 'Pendrive & storage',
  equipment: 'Equipment', rent: 'Rent', utilities: 'Electricity & internet', software: 'Software', marketing: 'Marketing', other: 'Other',
};
export const STAFF_PAY_LABEL: Record<string, string> = { salary: 'Salary', event: 'Event fees', advance: 'Advance', bonus: 'Bonus' };
