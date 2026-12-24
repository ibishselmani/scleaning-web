// Week plan: who cleans which building on which day. A click on a job changes the workers, for one weekday or for every day.
import { useState } from '../../vendor/preact-htm.module.js?v=ca3ae9f75f';
import { html, Modal, usePrint } from '../ui.js?v=ca3ae9f75f';
import { applyBuildingEdit, isoDay, toUtcDate } from '../model.js?v=ca3ae9f75f';
import { addDays, assignWorkers, findWorker, hasWeekdays, isoWeek, mondayOf, plannedOn, timeSummary, weekPlan, weekRows } from '../plan.js?v=ca3ae9f75f';

const shortDate = (d) => `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.`;
const jobKind = (e) => (e.overlaps ? ' bad' : e.isReplacement ? ' info' : e.workerCodes.length ? '' : ' warn');

export function WeekPlan({ ctx }) {
  const { data, t } = ctx;
  const today = toUtcDate(new Date());
  const [week, setWeek] = useState(mondayOf(today));
  const [editing, setEditing] = useState(null);
  const [printView, print] = usePrint();
  const days = weekPlan(data.buildings, week);
  const { open, rows } = weekRows(days, data.workers);
  const label = `${t('wp.week')} ${isoWeek(week)} · ${shortDate(week)} – ${shortDate(addDays(week, 6))}`;

  const cells = (list, printing) => list.map((entries, i) => html`<td class=${days[i].date.getTime() === today.getTime() && !printing ? 'today' : ''}>
    ${entries.map((e) => (printing ? html`<div class="doc-job"><b>${e.building.name}</b>${timeSummary(e.building) ? html`<br />${timeSummary(e.building)}` : null}${e.isReplacement ? html`<br />${t('wp.replacement')}` : null}</div>`
      : html`<button class=${`job${jobKind(e)}`} onClick=${() => setEditing(e)}><b>${e.building.name}</b>
        ${timeSummary(e.building) && html`<span>${timeSummary(e.building)}</span>`}
        ${e.overlaps && html`<span class="tag">${t('wp.overlap')}</span>`}
        ${e.isReplacement && html`<span class="tag">${t('wp.replacement')}</span>`}</button>`))}</td>`);
  const table = (printing) => html`<table class=${printing ? 'doc-table' : 'plan'}>
    <thead><tr><th>${t('rep.worker')}</th>${days.map((d) => html`<th class=${d.date.getTime() === today.getTime() && !printing ? 'today' : ''}>${t(`day.${isoDay(d.date)}`)} ${shortDate(d.date)}</th>`)}</tr></thead>
    <tbody>
      ${open.some((l) => l.length) && html`<tr><th>${t('wp.open')}</th>${cells(open, printing)}</tr>`}
      ${rows.map((r) => html`<tr key=${r.id}><th>${r.name}${r.missing ? html`<br /><small class="muted">${t('w.inactive')}</small>` : null}</th>${cells(r.days, printing)}</tr>`)}
    </tbody></table>`;

  return html`<div>
    <div class="top"><h1>${t('nav.weekplan')}</h1>
      <button class="btn ghost" onClick=${() => setWeek(addDays(week, -7))} aria-label=${t('wp.previous')} title=${t('wp.previous')}>‹</button>
      <b class="week">${label}</b>
      <button class="btn ghost" onClick=${() => setWeek(addDays(week, 7))} aria-label=${t('wp.next')} title=${t('wp.next')}>›</button>
      <button class="btn ghost" disabled=${week.getTime() === mondayOf(today).getTime()} onClick=${() => setWeek(mondayOf(today))}>${t('wp.today')}</button>
      <button class="btn ghost" onClick=${() => print(html`<div class="doc landscape"><div class="doc-head"><div><h1>${t('nav.weekplan')}</h1><div>${data.company.companyName || ''}</div></div><b>${label}</b></div>${table(true)}</div>`)}>${t('wp.print')}</button></div>
    <p class="hint">${t('wp.hint')}</p>
    ${data.buildings.length === 0 ? html`<section class="card"><p class="muted">${t('b.none')}</p></section>` : html`<section class="card plan-wrap">${table(false)}</section>`}
    ${editing && html`<${AssignWorkers} ctx=${ctx} entry=${editing} onClose=${() => setEditing(null)} />`}
    ${printView}
  </div>`;
}

/**
 * Edits the building exactly as it was when the job was clicked. If a phone changes it meanwhile, the revision check
 * refuses the save instead of overwriting that change.
 */
function AssignWorkers({ ctx, entry, onClose }) {
  const { data, t, cloud, run, handleCas } = ctx;
  const b = entry.building;
  const day = isoDay(entry.date);
  const active = data.workers.filter((w) => w.active).sort((x, y) => x.name.localeCompare(y.name));
  const activeOf = (codes) => [...new Set(codes.map((c) => findWorker(c, active)?.workerCode).filter(Boolean))];
  const planned = plannedOn(b, day);
  const [chosen, setChosen] = useState(() => activeOf(planned));
  const [onlyDay, setOnlyDay] = useState(hasWeekdays(b));
  const [busy, setBusy] = useState(false);
  // Codes of workers who are no longer active stay as they are, so saving never drops someone silently.
  const hidden = planned.filter((c) => !findWorker(c, active));
  const otherDays = !onlyDay && Object.keys(b.dayWorkerCodes || {}).length > 0;

  const save = async () => {
    setBusy(true);
    const next = applyBuildingEdit(b, assignWorkers(b, onlyDay ? day : null, [...hidden, ...chosen]));
    const res = await run(() => cloud.saveBuilding(next, b.updatedAtMs, b._sort ?? 0));
    setBusy(false);
    if (res) { handleCas(res, t('saved')); onClose(); }
  };
  return html`<${Modal} title=${b.name} onClose=${onClose}>
    <p class="muted">${[b.address, timeSummary(b)].filter(Boolean).join(' · ')}</p>
    ${hasWeekdays(b) && html`<div class="chips">
      <button class=${`chip${onlyDay ? ' on' : ''}`} aria-pressed=${onlyDay} onClick=${() => setOnlyDay(true)}>${t('wp.onlyDay', t(`dayLong.${day}`))}</button>
      <button class=${`chip${onlyDay ? '' : ' on'}`} aria-pressed=${!onlyDay} onClick=${() => setOnlyDay(false)}>${t('wp.allDays')}</button></div>`}
    ${entry.isReplacement && html`<div class="notice">${t('wp.replacementHint')}</div>`}
    ${otherDays && html`<div class="notice">${t('wp.allDaysHint')}</div>`}
    <div class="checklist">${active.map((w) => html`<label key=${w.id}><input type="checkbox" checked=${chosen.includes(w.workerCode)}
      onChange=${(e) => setChosen(e.target.checked ? [...chosen, w.workerCode] : chosen.filter((c) => c !== w.workerCode))} /> ${w.name} <span class="muted">(${w.workerCode})</span></label>`)}</div>
    ${!chosen.length && !hidden.length && html`<p class="hint">${t('wp.nobodyHint')}</p>`}
    <div class="actions"><span class="grow"></span><button class="btn ghost" onClick=${onClose}>${t('common.cancel')}</button>
      <button class="btn" disabled=${busy} onClick=${save}>${busy ? t('common.wait') : t('common.save')}</button></div>
  <//>`;
}
