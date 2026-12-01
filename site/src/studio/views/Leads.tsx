// Leads (owners): website inquiries and date checks, plus ones added by hand.
// New → Quoted → Booked / Lost. Each lead shows whether its dates are free and
// turns into a booking with one click.
import { useState } from 'preact/hooks';
import { api, useApi } from '../lib/api';
import { bsLabel, nepalDay, todayIso } from '../lib/bs';
import { leadReply } from '../lib/messages';
import { npr } from '../lib/money';
import { LEAD_FORM_LABEL, LEAD_STATUS_LABEL, type BookingKind, type CalendarEvent, type Lead, type LeadEvent, type LeadStatus } from '../lib/types';
import { KIND_LABEL } from '../ui/BookingFields';
import { BsDateInput } from '../ui/BsDateInput';
import { ErrorNote, Field, Loading, Options, useForm, useSave } from '../ui/forms';
import { WhatsAppButton } from '../ui/WhatsAppButton';

const TABS = { open: 'New & quoted', new: 'New', quoted: 'Quoted', booked: 'Booked', lost: 'Lost', checks: 'Date checks', all: 'All' } as const;
type Tab = keyof typeof TABS;
/** Date checks without a phone or email are only a signal of demand, so they get their own tab. */
const isBareCheck = (l: Lead) => l.form === 'check' && !l.phone && !l.email;
const inTab: Record<Tab, (l: Lead) => boolean> = {
  open: (l) => (l.status === 'new' || l.status === 'quoted') && !isBareCheck(l),
  new: (l) => l.status === 'new' && !isBareCheck(l),
  quoted: (l) => l.status === 'quoted',
  booked: (l) => l.status === 'booked',
  lost: (l) => l.status === 'lost',
  checks: isBareCheck,
  all: () => true,
};

const receivedOn = (l: Lead) => bsLabel(nepalDay(l.created_at));

/** Events already booked on the lead's requested dates. */
function useBusy(events: LeadEvent[]) {
  const dates = events.map((e) => e.date).filter(Boolean).sort() as string[];
  const { data } = useApi<CalendarEvent[]>(dates.length ? `/events?from=${dates[0]}&to=${dates.at(-1)}` : null);
  const on = (date: string | null) => (date && data ? data.filter((e) => e.date === date) : null);
  const anyKnown = dates.length > 0 && !!data;
  return { on, free: anyKnown ? dates.every((d) => !on(d)!.length) : null };
}

export function Leads() {
  const { data, error, loading } = useApi<Lead[]>('/leads');
  const [tab, setTab] = useState<Tab>('open');
  const [q, setQ] = useState('');
  const rows = (data ?? []).filter(inTab[tab])
    .filter((l) => `${l.name ?? ''} ${l.phone ?? ''} ${l.email ?? ''} ${l.venue ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const count = (t: Tab) => (data ?? []).filter(inTab[t]).length;
  const followUps = (data ?? []).filter((l) => l.follow_up && l.follow_up <= todayIso() && (l.status === 'new' || l.status === 'quoted'));

  return (
    <section>
      <header class="page-head">
        <div><p class="eyebrow">Leads</p><h1>Inquiries</h1></div>
        <a class="btn" href="#/leads/new">Add lead</a>
      </header>
      {followUps.length > 0 && (
        <p class="note-box">Follow up today: {followUps.map((l, i) => <>{i ? ', ' : ''}<a href={`#/leads/${l.id}`}>{l.name || 'Unnamed'}</a></>)}</p>
      )}
      <div class="load">
        {(Object.keys(TABS) as Tab[]).map((t) => <button class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{TABS[t]} · {count(t)}</button>)}
      </div>
      <div class="row filters"><input type="search" placeholder="Search name, phone, venue" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
      <ErrorNote error={error} />
      {loading && !data && <Loading />}
      {data && (
        <table class="tbl">
          <thead><tr><th>Received</th><th>Name</th><th>Asked about</th><th>From</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr onClick={() => (location.hash = `#/leads/${l.id}`)}>
                <td>{receivedOn(l)}<br /><small class="muted">{LEAD_FORM_LABEL[l.form]}</small></td>
                <td><a href={`#/leads/${l.id}`}><b>{l.name || 'No name given'}</b></a><br /><small class="muted">{l.phone || l.email || '—'}</small></td>
                <td>{l.event_date ? bsLabel(l.event_date) : l.events.find((e) => e.text)?.text ?? '—'}{l.venue && <><br /><small class="muted">{l.venue}</small></>}</td>
                <td>{l.heard_from ?? <span class="muted">—</span>}</td>
                <td><span class={`tag l-${l.status}`}>{LEAD_STATUS_LABEL[l.status]}</span>{l.quote ? <><br /><small>{npr(l.quote)}</small></> : null}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} class="muted">No leads here.</td></tr>}
          </tbody>
        </table>
      )}
      <p class="muted">Website inquiries arrive here by themselves. Date checks from the "Check your date" box are listed separately unless they left a number.</p>
    </section>
  );
}

/* ---------- one lead ---------- */

export function LeadDetail({ id }: { id: number }) {
  const { data: lead, error, loading, setData } = useApi<Lead>(`/leads/${id}`);
  const [mode, setMode] = useState<'view' | 'edit' | 'book'>('view');
  const del = useSave();
  const busy = useBusy(lead?.events ?? []);
  if (loading && !lead) return <Loading />;
  if (error || !lead) return <ErrorNote error={error || 'Not found'} />;

  const remove = () => confirm('Delete this lead?') && del.run(async () => { await api(`/leads/${lead.id}`, 'DELETE'); location.hash = '#/leads'; });
  const details = Object.entries(lead.details).filter(([k]) => !k.startsWith('date-') && !k.startsWith('cal-') && k !== 'country-code');

  return (
    <section>
      <header class="page-head">
        <div>
          <p class="eyebrow"><a href="#/leads">Leads</a> · {LEAD_FORM_LABEL[lead.form]} · {receivedOn(lead)}</p>
          <h1>{lead.name || 'No name given'} <span class={`tag l-${lead.status}`}>{LEAD_STATUS_LABEL[lead.status]}</span></h1>
        </div>
        <div class="row">
          <WhatsAppButton phone={lead.phone} message={leadReply(lead, busy.free)}>Reply on WhatsApp</WhatsAppButton>
          {lead.booking_id
            ? <a class="btn" href={`#/bookings/${lead.booking_id}`}>Open booking</a>
            : <button class="btn" onClick={() => setMode('book')}>Create booking</button>}
        </div>
      </header>

      {mode === 'book' && <ConvertLead lead={lead} onCancel={() => setMode('view')} />}
      {mode === 'edit' && <LeadForm lead={lead} onCancel={() => setMode('view')} onSaved={(l) => { setData(l); setMode('view'); }} />}

      <div class="cols">
        <div class="card">
          <h2>Requested dates</h2>
          {lead.events.length === 0 && <p class="muted">No dates given.</p>}
          <ul class="dates">
            {lead.events.map((e) => {
              const taken = busy.on(e.date);
              return (
                <li>
                  <b>{e.name}</b>: {e.date ? bsLabel(e.date) : e.text || 'no date'}
                  {e.text && e.date && <small class="muted"> (typed "{e.text}")</small>}
                  {!e.date && e.text && <small class="warn"> · could not read this date, fix it under Edit</small>}
                  {taken && (taken.length
                    ? <div class="busy">Busy: {taken.map((t, i) => <>{i ? ', ' : ''}<a href={`#/bookings/${t.booking_id}`}>{t.title} · {t.name}</a> ({t.crew.length} crew)</>)}</div>
                    : <div class="free">Free: nothing booked that day</div>)}
                </li>
              );
            })}
          </ul>
        </div>
        <div class="card">
          <h2>Contact <button class="link" onClick={() => setMode('edit')}>Edit</button></h2>
          <dl class="kv">
            <dt>Phone</dt><dd>{lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : '—'}</dd>
            {lead.email && <><dt>Email</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></>}
            {lead.reply_via && <><dt>Reply by</dt><dd>{lead.reply_via}</dd></>}
            {lead.heard_from && <><dt>Found us</dt><dd>{lead.heard_from}</dd></>}
            {lead.quote ? <><dt>Quoted</dt><dd>{npr(lead.quote)}</dd></> : null}
            {lead.follow_up && <><dt>Follow up</dt><dd>{bsLabel(lead.follow_up)}</dd></>}
            {lead.lost_reason && <><dt>Lost because</dt><dd>{lead.lost_reason}</dd></>}
            {lead.notes && <><dt>Our notes</dt><dd class="pre">{lead.notes}</dd></>}
          </dl>
        </div>
      </div>

      {(lead.message || details.length > 0) && (
        <div class="card">
          <h2>What they sent</h2>
          {lead.message && <p class="pre">{lead.message}</p>}
          <dl class="kv">{details.filter(([k]) => !['message', 'brief', 'name', 'phone', 'email', 'source', 'reply-via', 'events'].includes(k)).map(([k, val]) => <><dt>{k.replace(/-/g, ' ')}</dt><dd>{val}</dd></>)}</dl>
        </div>
      )}
      <ErrorNote error={del.error} />
      <p><button class="link danger" onClick={remove}>Delete lead</button></p>
    </section>
  );
}

/* ---------- add / edit ---------- */

const formValues = (l?: Lead) => ({
  name: l?.name ?? '', phone: l?.phone ?? '', email: l?.email ?? '', reply_via: l?.reply_via ?? '', heard_from: l?.heard_from ?? '',
  package: l?.package ?? '', budget: l?.budget ?? '', venue: l?.venue ?? '', message: l?.message ?? '',
  events: l?.events ?? [{ name: 'Wedding', text: null, date: null }] as LeadEvent[],
  status: (l?.status ?? 'new') as LeadStatus, quote: l?.quote ?? null as number | null, follow_up: l?.follow_up ?? null as string | null,
  lost_reason: l?.lost_reason ?? '', notes: l?.notes ?? '',
});

/** Rows of event name + BS date, shared by the lead and "create booking" forms. */
function EventDates({ events, onChange }: { events: LeadEvent[]; onChange: (e: LeadEvent[]) => void }) {
  const set = (i: number, patch: Partial<LeadEvent>) => onChange(events.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div class="evlist">
      {events.map((e, i) => (
        <div class="row">
          <input style="max-width:180px" value={e.name} onInput={(x) => set(i, { name: x.currentTarget.value })} aria-label="Event" />
          {e.date ? <BsDateInput value={e.date} onChange={(d) => set(i, { date: d })} />
            : <button type="button" class="btn ghost sm" onClick={() => set(i, { date: todayIso() })}>Set date{e.text ? ` ("${e.text}")` : ''}</button>}
          <button type="button" class="link danger" onClick={() => onChange(events.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" class="btn ghost sm" onClick={() => onChange([...events, { name: '', text: null, date: null }])}>+ Add date</button>
    </div>
  );
}

export function LeadForm({ lead, onSaved, onCancel }: { lead?: Lead; onSaved: (l: Lead) => void; onCancel: () => void }) {
  const form = useForm(formValues(lead));
  const save = useSave();
  const v = form.values;
  const submit = (e: Event) => {
    e.preventDefault();
    save.run(async () => onSaved(await api<Lead>(lead ? `/leads/${lead.id}` : '/leads', lead ? 'PUT' : 'POST', { ...v, events: v.events.filter((x) => x.name) })));
  };
  return (
    <form class="card" onSubmit={submit}>
      <h2>{lead ? 'Edit lead' : 'New lead'}</h2>
      <div class="grid">
        <Field label="Name"><input required value={v.name} onInput={form.on('name')} placeholder="e.g. Aashma & Rohan" /></Field>
        <Field label="Phone"><input value={v.phone} onInput={form.on('phone')} placeholder="98XXXXXXXX" /></Field>
        <Field label="Email"><input type="email" value={v.email} onInput={form.on('email')} /></Field>
        <Field label="Found us through"><input list="lead-sources" value={v.heard_from} onInput={form.on('heard_from')} /></Field>
        <datalist id="lead-sources"><option value="Instagram" /><option value="Facebook" /><option value="TikTok" /><option value="Google" /><option value="Friend / family" /><option value="Venue" /><option value="Repeat client" /></datalist>
        <Field label="Package"><input value={v.package} onInput={form.on('package')} /></Field>
        <Field label="Venue / city"><input value={v.venue} onInput={form.on('venue')} /></Field>
        <Field label="Dates (BS)" wide><EventDates events={v.events} onChange={(ev) => form.set('events', ev)} /></Field>
        <Field label="Status">
          <select value={v.status} onChange={(e) => form.set('status', e.currentTarget.value as LeadStatus)}>
            <Options labels={{ new: 'New', quoted: 'Quoted', lost: 'Lost' }} />
          </select>
        </Field>
        <Field label="Quote (NPR)"><input type="number" min="0" step="500" value={v.quote ?? ''} onInput={form.on('quote')} /></Field>
        <Field label="Follow up on (BS)">
          {v.follow_up ? <span class="row"><BsDateInput value={v.follow_up} onChange={(d) => form.set('follow_up', d)} /><button type="button" class="link" onClick={() => form.set('follow_up', null)}>Clear</button></span>
            : <button type="button" class="btn ghost sm" onClick={() => form.set('follow_up', todayIso())}>Set a reminder</button>}
        </Field>
        {v.status === 'lost' && <Field label="Why lost"><input list="lost-reasons" value={v.lost_reason} onInput={form.on('lost_reason')} /></Field>}
        <datalist id="lost-reasons"><option value="Price" /><option value="Date taken" /><option value="Chose another studio" /><option value="No reply" /><option value="Event cancelled" /></datalist>
        <Field label="What they asked" wide><textarea rows={2} value={v.message} onInput={form.on('message')} /></Field>
        <Field label="Our notes" wide><textarea rows={2} value={v.notes} onInput={form.on('notes')} /></Field>
      </div>
      <ErrorNote error={save.error} />
      <div class="row"><button class="btn" disabled={save.busy}>{save.busy ? 'Saving…' : 'Save'}</button><button type="button" class="btn ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function NewLead() {
  return (
    <section>
      <header class="page-head"><div><p class="eyebrow"><a href="#/leads">Leads</a></p><h1>Add a lead</h1></div></header>
      <LeadForm onSaved={(l) => (location.hash = `#/leads/${l.id}`)} onCancel={() => (location.hash = '#/leads')} />
    </section>
  );
}

/* ---------- lead -> booking ---------- */

function ConvertLead({ lead, onCancel }: { lead: Lead; onCancel: () => void }) {
  const form = useForm({
    title: lead.name ?? '', kind: (lead.form === 'commercial' ? 'commercial' : 'wedding') as BookingKind,
    package: lead.package ?? '', total_price: lead.quote, events: lead.events.filter((e) => e.date || e.text),
  });
  const save = useSave();
  const v = form.values;
  const submit = (e: Event) => {
    e.preventDefault();
    save.run(async () => {
      const { booking_id } = await api<{ booking_id: number }>(`/leads/${lead.id}/booking`, 'POST', v);
      location.hash = `#/bookings/${booking_id}`;
    });
  };
  return (
    <form class="card" onSubmit={submit}>
      <h2>Create booking from this lead</h2>
      <div class="grid">
        <Field label="Booking name"><input required value={v.title} onInput={form.on('title')} /></Field>
        <Field label="Type"><select value={v.kind} onChange={(e) => form.set('kind', e.currentTarget.value as BookingKind)}><Options labels={KIND_LABEL} /></select></Field>
        <Field label="Package"><input value={v.package} onInput={form.on('package')} /></Field>
        <Field label="Price (NPR)"><input type="number" min="0" step="500" value={v.total_price ?? ''} onInput={form.on('total_price')} /></Field>
        <Field label="Events" wide hint="Only events with a date are added; you can add more on the booking page."><EventDates events={v.events} onChange={(ev) => form.set('events', ev)} /></Field>
      </div>
      <ErrorNote error={save.error} />
      <div class="row"><button class="btn" disabled={save.busy}>{save.busy ? 'Creating…' : 'Create booking'}</button><button type="button" class="btn ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
