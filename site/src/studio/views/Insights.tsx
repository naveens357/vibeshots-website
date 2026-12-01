// Insights (owners): lead conversion by source, inquiries per month, team
// workload per BS month, and money per month, for a fiscal year.
import { useState } from 'preact/hooks';
import { useApi } from '../lib/api';
import { todayIso } from '../lib/bs';
import { type FinanceData, fiscalYear, monthKey, monthLabel, monthRange, nextMonth, summarizeMonth } from '../lib/finance';
import { bySource, funnel, leadMonth, leadsPerMonth, realLeads, workload } from '../lib/insights';
import { npr } from '../lib/money';
import type { CalendarEvent, Lead } from '../lib/types';
import { ErrorNote, Loading } from '../ui/forms';

const short = (k: string) => monthLabel(k).slice(0, 3);

export function Insights() {
  const [year, setYear] = useState(0); // 0 = this fiscal year, -1 = last one…
  const months = fiscalYear(monthRange(nextMonth(monthKey(todayIso()), year * 12)).from);
  const from = monthRange(months[0]).from;
  const to = monthRange(months.at(-1)!).to;
  const leads = useApi<Lead[]>('/leads');
  const events = useApi<CalendarEvent[]>(`/events?from=${from}&to=${to}`);
  const money = useApi<FinanceData>(`/finance?from=${from}&to=${to}`);

  const yearLeads = realLeads(leads.data ?? []).filter((l) => months.includes(leadMonth(l)));
  const f = funnel(yearLeads);
  const perMonth = leadsPerMonth(yearLeads, months);
  const maxLeads = Math.max(1, ...perMonth.map((m) => m.count));
  const work = workload(events.data ?? [], months);
  const maxWork = Math.max(1, ...work.people.flatMap((p) => Object.values(p.counts)));
  const sums = money.data ? months.map((k) => summarizeMonth(money.data!, k)) : [];
  const checks = (leads.data ?? []).filter((l) => l.form === 'check' && months.includes(leadMonth(l))).length;

  return (
    <section>
      <header class="page-head">
        <div><p class="eyebrow">Insights</p><h1>Fiscal year {months[0].slice(0, 4)}/{months.at(-1)!.slice(2, 4)}</h1></div>
        <div class="row">
          <button class="btn ghost" onClick={() => setYear(year - 1)}>← Previous year</button>
          {year !== 0 && <button class="btn ghost" onClick={() => setYear(0)}>This year</button>}
          {year < 0 && <button class="btn ghost" onClick={() => setYear(year + 1)}>Next year →</button>}
        </div>
      </header>
      <ErrorNote error={leads.error || events.error || money.error} />
      {(leads.loading || events.loading) && !leads.data && <Loading />}

      <div class="stats">
        <div><b>{f.total}</b><span>inquiries{checks ? ` (+${checks} date checks)` : ''}</span></div>
        <div><b>{f.booked}</b><span>booked</span></div>
        <div><b>{f.rate}%</b><span>of decided leads booked</span></div>
        <div class={f.open ? 'alert' : ''}><b>{f.open + f.quoted}</b><span>still open ({f.quoted} quoted)</span></div>
      </div>

      <div class="cols">
        <div class="card">
          <h3 class="sub">Where bookings come from</h3>
          {yearLeads.length === 0 ? <p class="muted">No inquiries this year yet.</p> : (
            <table class="tbl compact">
              <thead><tr><th>Source</th><th class="num">Leads</th><th class="num">Booked</th><th class="num">Lost</th><th class="num">Rate</th></tr></thead>
              <tbody>{bySource(yearLeads).map((s) => (
                <tr><td>{s.source}</td><td class="num">{s.total}</td><td class="num">{s.booked}</td><td class="num">{s.lost}</td><td class="num"><b>{s.rate}%</b></td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
        <div class="card">
          <h3 class="sub">Inquiries per month</h3>
          <div class="vbars">{perMonth.map((m) => (
            <div title={`${monthLabel(m.key)}: ${m.count} inquiries, ${m.booked} booked`}>
              <span class="vbar" style={`height:${(m.count / maxLeads) * 100}%`}><span class="vbar in" style={`height:${m.count ? (m.booked / m.count) * 100 : 0}%`} /></span>
              <small>{short(m.key)}</small><small class="muted">{m.count || ''}</small>
            </div>
          ))}</div>
          <p class="muted"><span class="dot in" /> booked <span class="dot" /> other inquiries</p>
        </div>
      </div>

      <section class="group">
        <h2>Team workload <small>shoots per person per BS month</small></h2>
        <div class="scroll">
          <table class="tbl compact heat">
            <thead><tr><th>Person</th>{months.map((k) => <th class="num">{short(k)}</th>)}<th class="num">Total</th></tr></thead>
            <tbody>
              {work.people.map((p) => (
                <tr><td><b>{p.name}</b></td>
                  {months.map((k) => <td class="num" style={p.counts[k] ? `background:rgba(142,27,27,${0.08 + (p.counts[k] / maxWork) * 0.5})` : ''}>{p.counts[k] ?? ''}</td>)}
                  <td class="num"><b>{p.total}</b></td></tr>
              ))}
              <tr class="foot"><td>Events</td>{months.map((k) => <td class="num">{work.eventsPerMonth[k] || ''}</td>)}<td class="num">{(events.data ?? []).length}</td></tr>
            </tbody>
          </table>
        </div>
        {work.people.length === 0 && events.data && <p class="muted">No crew assigned to events this year yet.</p>}
      </section>

      {sums.length > 0 && (
        <section class="group">
          <h2>Money per month <small><a href="#/money">open Money</a></small></h2>
          <div class="scroll">
            <table class="tbl compact">
              <thead><tr><th /> {months.map((k) => <th class="num">{short(k)}</th>)}</tr></thead>
              <tbody>
                <tr><td>Received</td>{sums.map((s) => <td class="num">{s.income ? npr(s.income).replace('NPR ', '') : ''}</td>)}</tr>
                <tr><td>Spent + team</td>{sums.map((s) => <td class="num">{s.costs + s.staffPay ? npr(s.costs + s.staffPay).replace('NPR ', '') : ''}</td>)}</tr>
                <tr class="foot"><td>Profit</td>{sums.map((s) => <td class={`num${s.profit < 0 ? ' neg' : ''}`}>{s.profit ? npr(s.profit).replace('NPR ', '') : ''}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
