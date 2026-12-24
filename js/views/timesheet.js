// Stundenzettel (staff hours): visit times of one worker or the whole team in one month, to print or save as PDF.
// Internal list like the app's GermanPdfGenerator.generateWorkerTimesheetPdf; it never goes to clients.
import { useState, useEffect } from '../../vendor/preact-htm.module.js?v=ca3ae9f75f';
import { html, Field, Select, Modal, logoSrc } from '../ui.js?v=ca3ae9f75f';
import { isVisitOf, totalMinutes, visitsInMonth } from '../plan.js?v=ca3ae9f75f';

const monthKey = (back) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const hoursText = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
const decimal = (m) => (m / 60).toFixed(2).replace('.', ',');

export function StaffHours({ ctx, workerId = '', print, onClose }) {
  const { cloud, data, t, notify } = ctx;
  const [month, setMonth] = useState(monthKey(1)); // last month, or this one when last month has no visits
  const [picked, setPicked] = useState(false);
  const [who, setWho] = useState(workerId);
  const [loaded, setLoaded] = useState(null); // {month, reports}
  useEffect(() => {
    let alive = true;
    const [y, m] = month.split('-').map(Number);
    // Reports are stored by check-in; one day earlier also finds a night shift that ended in this month.
    cloud.loadReports({ fromMs: new Date(y, m - 1, 0).getTime(), toMs: new Date(y, m, 1).getTime() })
      .then((r) => {
        if (!alive) return;
        const reports = visitsInMonth(r, month);
        if (!reports.length && !picked && month !== monthKey(0)) setMonth(monthKey(0));
        else setLoaded({ month, reports });
      })
      .catch((e) => { if (alive) { notify(e.message === 'network' ? t('err.network') : t('err.generic', e.message), 'err'); onClose(); } });
    return () => { alive = false; };
  }, [month]);
  const ready = loaded?.month === month;
  const worker = data.workers.find((w) => w.id === who) || null;
  const visits = ready ? loaded.reports.filter((r) => !worker || isVisitOf(r, worker, data.workers)) : [];
  const options = [['', t('th.team')], ...data.workers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((w) => [w.id, `${w.name} (${w.workerCode})${w.active ? '' : ` · ${t('w.inactive')}`}`])];
  return html`<${Modal} title=${t('th.title')} onClose=${onClose}>
    <div class="form two">
      <${Field} label=${t('rep.month')}><input class="in" type="month" value=${month} onInput=${(e) => { if (e.target.value) { setPicked(true); setMonth(e.target.value); } }} /><//>
      <${Field} label=${t('rep.worker')}><${Select} value=${who} onChange=${setWho} options=${options} /><//>
    </div>
    <div class="kpis small two"><div class="kpi flat"><b>${ready ? visits.length : '…'}</b><small>${t('ov.visits')}</small></div>
      <div class="kpi flat"><b>${ready ? hoursText(totalMinutes(visits)) : '…'}</b><small>${t('th.time')}</small></div></div>
    <p class="hint">${t('th.note')}</p>
    <div class="actions"><span class="grow"></span><button class="btn ghost" onClick=${onClose}>${t('common.cancel')}</button>
      <button class="btn" disabled=${!visits.length} onClick=${() => { print(html`<${HoursPrint} company=${data.company} worker=${worker} month=${month} visits=${visits} />`); onClose(); }}>${t('rep.print')}</button></div>
  <//>`;
}

function HoursPrint({ company, worker, month, visits }) {
  const [y, m] = month.split('-');
  const minutes = totalMinutes(visits);
  const label = worker ? worker.name : 'Gesamtes Team';
  return html`<div class="doc">
    <div class="doc-head"><div><h1>Stundenzettel</h1><div>Einsatzzeiten aus der App · Zeitraum: ${m}/${y}</div><div>${company.companyName || ''}</div></div>
      ${company.logoBase64 && html`<img class="doc-logo" src=${logoSrc(company.logoBase64)} alt="" />`}</div>
    <p><b>${label}</b>${worker ? ` (Personal-Code: ${worker.workerCode})` : ''}<br />Einsätze: ${visits.length} · Einsatzzeit gesamt: <b>${decimal(minutes)} Std.</b> (${hoursText(minutes)})</p>
    <table class="doc-table"><thead><tr><th>Datum</th><th>Beginn – Ende</th>${!worker && html`<th>Mitarbeiter</th>`}<th>Objekt</th><th>Nachweis / Protokoll</th><th>Dauer</th></tr></thead>
      <tbody>${visits.map((r) => html`<tr><td>${String(r.checkInFormatted).slice(0, 10)}</td><td>${String(r.checkInFormatted).slice(-5)} – ${String(r.checkOutFormatted).slice(-5)} Uhr</td>
        ${!worker && html`<td>${r.cleanerName}</td>`}<td>${r.buildingName}</td><td>${r.checkInMethod === 'QR_VERIFIED' ? 'QR-Scan' : 'Manuell'} · ${r.protocolNumber}</td>
        <td>${r.durationMinutes} Min. (${decimal(r.durationMinutes || 0)} h)</td></tr>`)}
        <tr><th colspan=${worker ? 4 : 5}>Summe Einsatzzeit (${visits.length} Einsätze)</th><th>${decimal(minutes)} Std.</th></tr></tbody></table>
    <div class="doc-sign"><span>Datum, Unterschrift Arbeitgeber</span>${worker && html`<span>Datum, Unterschrift Arbeitnehmer/in (${worker.name})</span>`}</div>
    <p class="doc-foot">Einsatzzeiten vom Check-in bis zum Check-out, ohne Fahrzeiten und Pausen. Nur für den internen Gebrauch.</p>
  </div>`;
}
