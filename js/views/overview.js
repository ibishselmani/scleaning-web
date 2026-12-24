import { html, Pill } from '../ui.js?v=ca3ae9f75f';
import { isoDay, toUtcDate } from '../model.js?v=ca3ae9f75f';
import { todayJobs, todayTotals, weekStats, workerNames } from '../plan.js?v=ca3ae9f75f';

const greeting = (hour) => (hour >= 4 && hour <= 11 ? 'ov.morning' : hour >= 12 && hour <= 17 ? 'ov.afternoon' : 'ov.evening');

export function Overview({ ctx }) {
  const { data, t, setView, lang } = ctx;
  const now = new Date();
  const jobs = todayJobs(data.buildings, data.recent, now);
  const totals = todayTotals(jobs);
  const { days, minutes } = weekStats(data.recent, now);
  const openIssues = data.issues.filter((i) => i.status !== 'RESOLVED');
  const due = jobs.filter((j) => j.open).length;
  const most = Math.max(1, ...days.map((d) => d.count));
  const number = (n) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
  const company = String(data.company.companyName || '').trim();

  return html`<div>
    <div class="top"><h1>${t(greeting(now.getHours()))}${company ? `, ${company}` : ''}</h1>
      <span class="muted">${t(`dayLong.${isoDay(toUtcDate(now))}`)}, ${now.toLocaleDateString(lang === 'sq' ? 'de' : lang, { day: 'numeric', month: lang === 'sq' ? 'numeric' : 'long', year: 'numeric' })}</span></div>
    <div class="kpis">
      <button class="kpi" onClick=${() => setView('weekplan')}><b>${totals.done} / ${totals.required}</b><small>${t('ov.todayDone')}</small></button>
      <button class="kpi" onClick=${() => setView('reports')}><b>${data.pending.length}</b><small>${t('ov.toReview')}</small></button>
      <button class="kpi" onClick=${() => setView('issues')}><b>${openIssues.length}</b><small>${t('ov.openIssues')}</small></button>
      <div class="kpi"><b>${number(minutes / 60)} h</b><small>${t('ov.teamHours')}</small></div>
    </div>
    <div class="grid2 wide-left">
      <section class="card">
        <h2>${!jobs.length ? t('ov.today') : due ? `${t('ov.stillDue')} · ${due}` : t('ov.allDone')}</h2>
        ${jobs.length === 0 ? html`<p class="muted">${t('ov.nothingToday')}</p>` : html`<table>
          <thead><tr><th>${t('b.name')}</th><th>${t('b.workers')}</th><th>${t('ov.time')}</th><th>${t('ov.visits')}</th></tr></thead>
          <tbody>${jobs.map((j) => html`<tr key=${j.building.id}>
            <td><b>${j.building.name}</b><br /><small class="muted">${j.building.address}</small></td>
            <td>${j.workers.length ? workerNames(j.workers, data.workers).join(', ') : html`<span class="muted">${t('wp.open')}</span>`}</td>
            <td>${j.time}${j.late ? html` <${Pill} kind="bad">${t('ov.late')}<//>` : null}</td>
            <td><${Pill} kind=${j.open ? 'warn' : 'ok'}>${j.done} / ${j.required}<//></td>
          </tr>`)}</tbody></table>`}
      </section>
      <div>
        <section class="card">
          <h2>${t('ov.last7')}</h2>
          <div class="bars">${days.map((d) => html`<div class="bar"><small>${d.count}</small><i style=${`height:${Math.round((d.count / most) * 80)}px`}></i><small class="muted">${t(`day.${isoDay(d.date)}`)}</small></div>`)}</div>
          <p class="muted small">${t('ov.perDay', number(days.reduce((s, d) => s + d.count, 0) / 7))}</p>
        </section>
        <section class="card">
          <h2>${t('ov.openIssues')}</h2>
          ${openIssues.length === 0 ? html`<p class="muted">${t('iss.none')}</p>` : html`<ul class="plain">
            ${openIssues.slice(0, 8).map((i) => html`<li><b>${i.title}</b> · ${i.buildingName || data.buildings.find((b) => b.id === i.buildingId)?.name || ''}${' '}
              <${Pill} kind=${i.status === 'OPEN' ? 'warn' : 'info'}>${t(`iss.${i.status}`)}<//></li>`)}
          </ul>`}
          ${data.pending.length > 0 && html`<p><button class="btn" onClick=${() => setView('reports')}>${t('ov.reviewNow', data.pending.length)}</button></p>`}
        </section>
      </div>
    </div>
  </div>`;
}
