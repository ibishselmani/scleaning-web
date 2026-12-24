import { render, useState, useEffect, useCallback, useMemo } from '../vendor/preact-htm.module.js?v=ca3ae9f75f';
import { html, Field, Input, Toggle, Select } from './ui.js?v=ca3ae9f75f';
import { Cloud, loadProjectConfig, saveProjectConfig, takeAuthRedirect, requestPasswordReset, setNewPassword } from './api.js?v=ca3ae9f75f';
import { makeT, LANGS, savedLang, saveLang } from './i18n.js?v=ca3ae9f75f';
import { Overview } from './views/overview.js?v=ca3ae9f75f';
import { WeekPlan } from './views/weekplan.js?v=ca3ae9f75f';
import { Buildings } from './views/buildings.js?v=ca3ae9f75f';
import { Workers } from './views/workers.js?v=ca3ae9f75f';
import { Reports } from './views/reports.js?v=ca3ae9f75f';
import { Issues } from './views/issues.js?v=ca3ae9f75f';
import { Invoices } from './views/invoices.js?v=ca3ae9f75f';
import { Company } from './views/company.js?v=ca3ae9f75f';
import { Templates } from './views/templates.js?v=ca3ae9f75f';

// The menu follows the app's tabs. Entries with several pages show them as tabs; every page keeps its own #address.
const MENU = [
  { id: 'overview', views: ['overview'] },
  { id: 'weekplan', views: ['weekplan'] },
  { id: 'reports', views: ['reports', 'issues'] },
  { id: 'buildings', views: ['buildings'] },
  { id: 'workers', views: ['workers'] },
  { id: 'invoices', views: ['invoices'] },
  { id: 'settings', views: ['company', 'templates'] },
];
const VIEWS = MENU.flatMap((m) => m.views);
const REFRESH_MS = 60000;
const IDLE_MS = 30 * 60000; // sign out after 30 min without use, unless "stay signed in" was chosen
const ACTIVE_KEY = 'scleaning.web.active';
const touchActive = () => { try { sessionStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch { /* private mode */ } };
const lastActive = () => { try { return Number(sessionStorage.getItem(ACTIVE_KEY)) || 0; } catch { return 0; } };
const pageUrl = () => location.origin + location.pathname;
// Simple line icons for the menu (24px grid, drawn with the text colour).
const ICONS = {
  overview: 'M4 11 12 4l8 7 M6 9.5V20h12V9.5 M10 20v-5h4v5',
  buildings: 'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16 M15 9h4a1 1 0 0 1 1 1v11 M3 21h18 M8 8h3 M8 12h3 M8 16h3',
  workers: 'M16 20v-1.5A3.5 3.5 0 0 0 12.5 15h-5A3.5 3.5 0 0 0 4 18.5V20 M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35 M15.5 4.2a3.5 3.5 0 0 1 0 6.6',
  reports: 'M9 3.5h6a1 1 0 0 1 1 1V6H8V4.5a1 1 0 0 1 1-1z M16 5h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2 M9 14l2 2 4-4',
  invoices: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6 M9 16h3',
  weekplan: 'M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z M4 10h16 M8 3.5v4 M16 3.5v4 M8 14h3 M13 14h3',
  settings: 'M4 7h9 M17 7h3 M15 5v4 M4 12h3 M11 12h9 M9 10v4 M4 17h9 M17 17h3 M15 15v4',
};
const NavIcon = ({ name }) => html`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[name]} /></svg>`;

function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  return { fromMs: new Date(y, m - 1, 1).getTime(), toMs: new Date(y, m, 1).getTime() };
}
const currentMonth = () => new Date().toISOString().slice(0, 7);

function ProjectFields({ t, url, setUrl, key, setKey }) {
  return html`<${Field} label=${t('login.url')} hint=${t('login.urlHint')}><${Input} value=${url} onInput=${setUrl} placeholder="https://xxxx.supabase.co" required /><//>
    <${Field} label=${t('login.key')} hint=${t('login.keyHint')}><${Input} value=${key} onInput=${setKey} required /><//>`;
}
const validUrl = (u) => /^https:\/\//.test(u.trim()) || /^http:\/\/(127\.0\.0\.1|localhost)/.test(u.trim());

function Login({ t, project, onDone, notice }) {
  const [url, setUrl] = useState(project?.url || '');
  const [key, setKey] = useState(project?.key || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showProject, setShowProject] = useState(!project);
  const [forgot, setForgot] = useState(false);
  const [info, setInfo] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!validUrl(url)) {
      setError(t('err.url'));
      return;
    }
    setBusy(true);
    if (forgot) {
      try {
        await requestPasswordReset({ url, key: key.trim() }, email, pageUrl());
        saveProjectConfig({ url: url.trim(), key: key.trim() });
        setInfo(t('login.resetSent'));
      } catch (err) {
        setError(err.status === 429 ? t('login.resetLimit') : err.message === 'network' ? t('err.network') : t('err.login', err.message));
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const cfg = { url: url.trim(), key: key.trim() };
      const cloud = new Cloud(cfg);
      await cloud.signIn(email, password, remember);
      saveProjectConfig(cfg);
      onDone(cloud);
    } catch (err) {
      setError(err.message === 'not_manager' ? t('err.notManager') : err.message === 'network' ? t('err.network') : t('err.login', err.message));
    } finally {
      setBusy(false);
    }
  };

  return html`<div class="login-wrap"><form class="card login" onSubmit=${submit}>
    <div class="brand big">S<span>Cleaning</span> Web</div>
    ${notice && html`<div class="notice">${notice}</div>`}
    <p class="muted">${forgot ? t('login.forgotIntro') : t('login.intro')}</p>
    ${showProject
      ? html`<${ProjectFields} t=${t} url=${url} setUrl=${setUrl} key=${key} setKey=${setKey} />`
      : html`<p class="muted small">${t('login.project')}: ${url} · <a href="#" onClick=${(e) => { e.preventDefault(); setShowProject(true); }}>${t('common.change')}</a></p>`}
    <${Field} label=${t('login.email')}><${Input} type="email" value=${email} onInput=${setEmail} autocomplete="username" required /><//>
    ${!forgot && html`<${Field} label=${t('login.password')}><${Input} type="password" value=${password} onInput=${setPassword} autocomplete="current-password" required /><//>
      <${Toggle} checked=${remember} onChange=${setRemember} label=${t('login.remember')} />`}
    ${error && html`<div class="error">${error}</div>`}
    ${info && html`<div class="notice ok">${info}</div>`}
    <button class="btn" disabled=${busy}>${busy ? t('common.wait') : forgot ? t('login.sendReset') : t('login.submit')}</button>
    <button type="button" class="link small" onClick=${() => { setForgot(!forgot); setError(''); setInfo(''); }}>${forgot ? t('login.backToLogin') : t('login.forgot')}</button>
  </form></div>`;
}

function ResetPassword({ t, project, token, onDone }) {
  const [url, setUrl] = useState(project?.url || '');
  const [key, setKey] = useState(project?.key || '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validUrl(url)) return setError(t('err.url'));
    if (pw.length < 8) return setError(t('login.pwShort'));
    if (pw !== pw2) return setError(t('login.pwMismatch'));
    setBusy(true);
    try {
      await setNewPassword({ url, key: key.trim() }, token, pw);
      saveProjectConfig({ url: url.trim(), key: key.trim() });
      onDone(t('login.pwChanged'));
    } catch (err) {
      setError(err.status === 401 || err.status === 403 ? t('login.linkExpired') : err.message === 'network' ? t('err.network') : t('err.login', err.message));
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return html`<div class="login-wrap"><form class="card login" onSubmit=${submit}>
    <div class="brand big">S<span>Cleaning</span> Web</div>
    <h2>${t('login.newPassword')}</h2>
    ${!project && html`<${ProjectFields} t=${t} url=${url} setUrl=${setUrl} key=${key} setKey=${setKey} />`}
    <${Field} label=${t('login.newPassword')}><${Input} type="password" value=${pw} onInput=${setPw} autocomplete="new-password" required /><//>
    <${Field} label=${t('login.repeatPassword')}><${Input} type="password" value=${pw2} onInput=${setPw2} autocomplete="new-password" required /><//>
    ${error && html`<div class="error">${error}</div>`}
    <button class="btn" disabled=${busy}>${busy ? t('common.wait') : t('common.save')}</button>
    <button type="button" class="link small" onClick=${() => onDone('')}>${t('common.cancel')}</button>
  </form></div>`;
}

function App() {
  const [redirect] = useState(() => takeAuthRedirect());
  const [recovery, setRecovery] = useState(redirect?.recoveryToken || null);
  const [loginNotice, setLoginNotice] = useState(redirect?.error ? 'login.linkExpired' : '');
  const [lang, setLang] = useState(savedLang());
  const t = useMemo(() => makeT(lang), [lang]);
  const [project] = useState(loadProjectConfig());
  const [cloud, setCloud] = useState(() => {
    const p = loadProjectConfig();
    if (!p) return null;
    const c = new Cloud(p);
    if (!c.signedIn || !c.companyId) return null;
    if (!c.remember && Date.now() - lastActive() > IDLE_MS) { c.signOut(); return null; }
    return c;
  });
  const [view, setView] = useState(() => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview'));
  const [data, setData] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState('');

  const notify = useCallback((text, kind = 'ok') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), kind === 'err' ? 7000 : 3500);
  }, []);

  const reload = useCallback(async () => {
    if (!cloud) return;
    try {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const [company, buildings, workers, issues, retired, monthReports, pending, recent] = await Promise.all([
        cloud.loadCompany(),
        cloud.loadBuildings(),
        cloud.loadWorkers(),
        cloud.loadIssues(),
        cloud.loadRetired(),
        cloud.loadReports(monthRange(month)),
        cloud.loadReports({ pendingOnly: true }),
        cloud.loadReports({ fromMs: todayStart - 7 * 86400000, toMs: todayStart + 2 * 86400000 }), // today, last 7 days, this week
      ]);
      setData({ company: company || {}, buildings, workers, issues, retired, monthReports, pending, recent, loadedAt: Date.now() });
      setLoadError('');
    } catch (err) {
      if (err.status === 401) {
        cloud.signOut();
        setCloud(null);
        return;
      }
      setLoadError(err.message === 'network' ? t('err.network') : err.message);
    }
  }, [cloud, month, t]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && reload(), REFRESH_MS);
    return () => clearInterval(id);
  }, [reload]);
  useEffect(() => {
    if (!cloud || cloud.remember) return undefined;
    let last = Date.now();
    touchActive();
    const mark = () => { if (Date.now() - last > 15000) touchActive(); last = Date.now(); };
    const check = () => {
      if (Date.now() - last > IDLE_MS) {
        cloud.signOut();
        setCloud(null);
        setData(null);
        setLoginNotice('login.idle');
      }
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    document.addEventListener('visibilitychange', check);
    const id = setInterval(check, 30000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, mark));
      document.removeEventListener('visibilitychange', check);
      clearInterval(id);
    };
  }, [cloud]);
  useEffect(() => { if (location.hash.slice(1) !== view) location.hash = view; }, [view]);
  useEffect(() => {
    const onHash = () => {
      const v = location.hash.slice(1);
      if (VIEWS.includes(v)) setView(v);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  /** Shows the right message for a CAS result; returns true when the write was accepted. */
  const handleCas = useCallback((res, okText) => {
    const st = String(res?.status || '').toLowerCase();
    if (st === 'ok' || st === 'idempotent') {
      if (okText) notify(okText);
      reload();
      return true;
    }
    const detail = res?.conflict_detail || '';
    const key = { conflict: 'cas.conflict', deleted: 'cas.deleted', duplicate_qr: 'cas.duplicateQr', retired_qr: 'cas.retiredQr' }[st]
      || (detail === 'qr_immutable_use_alias_or_retire' ? 'cas.qrImmutable' : 'cas.invalid');
    notify(t(key, detail), 'err');
    reload();
    return false;
  }, [notify, reload, t]);

  const run = useCallback(async (fn) => {
    try {
      return await fn();
    } catch (err) {
      notify(err.message === 'network' ? t('err.network') : t('err.generic', err.message), 'err');
      return null;
    }
  }, [notify, t]);

  const langCorner = html`<div class="lang-corner"><${Select} value=${lang} onChange=${(l) => { saveLang(l); setLang(l); }} options=${LANGS} /></div>`;
  if (recovery) {
    return html`<${ResetPassword} t=${t} project=${project} token=${recovery} onDone=${(msg) => { setRecovery(null); setLoginNotice(msg); }} />${langCorner}`;
  }
  if (!cloud) {
    const notice = loginNotice.startsWith('login.') ? t(loginNotice) : loginNotice;
    return html`<${Login} t=${t} project=${loadProjectConfig() || project} notice=${notice} onDone=${(c) => { setCloud(c); setData(null); setLoginNotice(''); }} />${langCorner}`;
  }

  const counts = data && {
    buildings: data.buildings.length,
    workers: data.workers.filter((w) => w.active).length,
    reports: data.pending.length,
    issues: data.issues.filter((i) => i.status !== 'RESOLVED').length,
  };
  const ctx = { cloud, data, reload, t, lang, notify, handleCas, run, month, setMonth, setView,
    actor: data?.company?.ownerName?.trim() || t('common.manager') };
  const menu = MENU.find((m) => m.views.includes(view));
  const View = { overview: Overview, weekplan: WeekPlan, buildings: Buildings, workers: Workers, reports: Reports, invoices: Invoices, issues: Issues, company: Company, templates: Templates }[view];

  return html`<div class="app">
    <nav class="side">
      <div class="brand">S<span>Cleaning</span> Web</div>
      ${MENU.map(({ id, views }) => html`<a href=${`#${views[0]}`} class=${menu.id === id ? 'on' : ''} onClick=${(e) => { e.preventDefault(); setView(views[0]); }}>
        <${NavIcon} name=${id} /><span class="lbl-nav">${t(`nav.${id}`)}</span>${counts && counts[id] ? html`<span class=${id === 'reports' ? 'badge' : 'count'}>${counts[id]}</span>` : null}
      </a>`)}
      <div class="side-foot">
        <div class="co">${data?.company?.companyName || cloud.companyName || ''}</div>
        <div class="muted small">${cloud.email}</div>
        <div class="side-actions">
          <${Select} value=${lang} onChange=${(l) => { saveLang(l); setLang(l); }} options=${LANGS} />
          <button class="btn ghost small" onClick=${() => { cloud.signOut(); setCloud(null); }}>${t('common.signOut')}</button>
        </div>
        <div class="muted small">${data ? t('common.updated', new Date(data.loadedAt).toLocaleTimeString(lang)) : ''}
          <button class="link" onClick=${reload}>${t('common.refresh')}</button></div>
      </div>
    </nav>
    <main class="main">
      ${loadError && html`<div class="error">${t('err.load', loadError)}</div>`}
      ${menu.views.length > 1 && html`<nav class="tabs">${menu.views.map((v) => html`<a href=${`#${v}`} class=${view === v ? 'on' : ''} aria-current=${view === v ? 'page' : undefined}
        onClick=${(e) => { e.preventDefault(); setView(v); }}>${t(`nav.${v}`)}${counts && counts[v] ? html` <span class="badge">${counts[v]}</span>` : null}</a>`)}</nav>`}
      ${data ? html`<${View} ctx=${ctx} />` : html`<div class="loading">${t('common.loading')}</div>`}
    </main>
    ${toast && html`<div class=${`toast ${toast.kind}`} role="status">${toast.text}</div>`}
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
