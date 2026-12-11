// Navigation owns module identity, responsive destinations, view history,
// command palette, and keyboard navigation. Financial state remains in the
// legacy model; navigating must never save or mutate financial records.
const moduleDefinitions = [
  { id: 'home', label: 'Overview', description: 'Your finances, at a glance', group: 'Cash Flow', shortcut: 'o', icon: 'M3 10 12 3l9 7v10H3Z M9 20v-7h6v7' },
  { id: 'transactions', label: 'Transactions', description: 'Income, expenses, transfers & automation', group: 'Cash Flow', shortcut: 't', icon: 'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4' },
  { id: 'budgets', label: 'Budgets', description: 'Monthly spending, with intention', group: 'Cash Flow', shortcut: 'b', icon: 'M12 3v9h9A9 9 0 0 0 12 3ZM8 4a9 9 0 1 0 12 12' },
  { id: 'salary', label: 'Salary', description: 'Earnings and payslip history', group: 'Cash Flow', shortcut: 's', icon: 'M4 7h16v13H4ZM8 7V3h8v4M4 12h16M10 12v3h4v-3' },
  { id: 'assets', label: 'Assets', description: 'Accounts, property, and balances', group: 'Net Worth', shortcut: 'a', icon: 'M3 9h18L12 3ZM5 10v9m7-9v9m7-9v9M3 21h18' },
  { id: 'investments', label: 'Investments', description: 'Savings and long-term growth', group: 'Net Worth', shortcut: 'i', icon: 'M3 17 9 11l4 4 8-11M15 4h6v6' },
  { id: 'liabilities', label: 'Liabilities', description: 'Loans, cards, and obligations', group: 'Net Worth', shortcut: 'l', icon: 'M3 5h18v14H3ZM3 10h18M6 15h4' },
  { id: 'tax', label: 'Tax Center', description: 'Your Bangladesh assessment year & simulator', group: 'Plan & Review', shortcut: 'x', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 7h6M9 11h6M9 15h3' },
  { id: 'planning', label: 'Planning', description: 'Goals, runway, and 5-year forecast', group: 'Plan & Review', shortcut: 'p', icon: 'M4 21V3m0 1h15l-3 5 3 5H4' },
  { id: 'reports', label: 'Reports', description: 'Trends, breakdowns, and reconciliation', group: 'Plan & Review', shortcut: 'r', icon: 'M4 3v18h17M8 17v-5m5 5V7m5 10V4' },
  { id: 'settings', label: 'Settings', description: 'Preferences, categories, PIN & backups', group: 'Manage', shortcut: ',', icon: 'M4 7h16M4 17h16M8 4v6m8 4v6' },
];
// Tuple adapter preserves existing settings and lookup callers.
const modules = moduleDefinitions.map(m => [m.id, m.label, m.description]);

const SIDEBAR_KEY = 'financeOS_sidebar';
const RECENT_VIEWS_KEY = 'financeOS_recentViews';
const viewHistoryStack = [];
const MAX_VIEW_HISTORY = 25;
let recentViews = [];

function loadRecentViews() {
  try {
    const raw = localStorage.getItem(RECENT_VIEWS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      recentViews = parsed.filter(id => moduleDefinitions.some(m => m.id === id)).slice(0, 6);
    }
  } catch (_) {
    recentViews = [];
  }
}

function recordRecentView(viewId) {
  if (!viewId || !moduleDefinitions.some(m => m.id === viewId)) return;
  recentViews = [viewId, ...recentViews.filter(id => id !== viewId)].slice(0, 6);
  try { localStorage.setItem(RECENT_VIEWS_KEY, JSON.stringify(recentViews)); } catch (_) {}
}

function captureNavContext() {
  const s = state?.settings || {};
  return {
    view: activeView || 'home',
    txTab: s.transactionViewTab || 'transactions',
    txType: s.transactionTypeFilter || '',
    txCategory: s.transactionCategoryFilter || '',
    txPeriod: s.transactionPeriodFilter || 'current',
    planTab: s.planningTab || 'goals',
    taxSeg: state?.taxSeg || 'summary',
    settingsSection: s.settingsSection || 'all',
  };
}

function sameNavContext(a, b) {
  if (!a || !b) return false;
  return a.view === b.view &&
    a.txTab === b.txTab &&
    a.txType === b.txType &&
    a.txCategory === b.txCategory &&
    a.txPeriod === b.txPeriod &&
    a.planTab === b.planTab &&
    a.taxSeg === b.taxSeg &&
    a.settingsSection === b.settingsSection;
}

function pushViewHistory(snapshot) {
  const entry = snapshot || captureNavContext();
  const top = viewHistoryStack[viewHistoryStack.length - 1];
  if (sameNavContext(top, entry)) return;
  viewHistoryStack.push(entry);
  if (viewHistoryStack.length > MAX_VIEW_HISTORY) viewHistoryStack.shift();
  updateBackButton();
}

function updateBackButton() {
  const btn = q('navBackBtn');
  if (!btn) return;
  const prev = viewHistoryStack[viewHistoryStack.length - 1];
  btn.hidden = !prev;
  if (prev) {
    const mod = moduleDefinitions.find(m => m.id === prev.view);
    const label = mod ? mod.label : 'previous view';
    btn.title = `Back to ${label} (Alt+←)`;
    btn.setAttribute('aria-label', `Back to ${label}`);
  }
}

function navigateBack() {
  if (!viewHistoryStack.length) return false;
  const prev = viewHistoryStack.pop();
  if (state?.settings) {
    state.settings.transactionViewTab = prev.txTab || 'transactions';
    state.settings.transactionTypeFilter = prev.txType || '';
    state.settings.transactionCategoryFilter = prev.txCategory || '';
    state.settings.transactionPeriodFilter = prev.txPeriod || 'current';
    state.settings.planningTab = prev.planTab || 'goals';
    state.settings.settingsSection = prev.settingsSection || 'all';
    if (typeof persistViewOnly === 'function') persistViewOnly();
  }
  if (state) state.taxSeg = prev.taxSeg || 'summary';
  updateBackButton();
  setView(prev.view, true, true, { skipHistory: true });
  return true;
}

function navigateWithContext(opts = {}) {
  const targetView = opts.view || activeView || 'home';
  const before = captureNavContext();
  let changedSubState = false;
  if (state?.settings) {
    if (opts.clearTxFilters) {
      state.settings.transactionTypeFilter = '';
      state.settings.transactionCategoryFilter = '';
      state.settings.transactionPeriodFilter = 'current';
      changedSubState = true;
    }
    if (opts.txTab !== undefined) { state.settings.transactionViewTab = opts.txTab; changedSubState = true; }
    if (opts.txType !== undefined) { state.settings.transactionTypeFilter = opts.txType; changedSubState = true; }
    if (opts.txCategory !== undefined) { state.settings.transactionCategoryFilter = opts.txCategory; changedSubState = true; }
    if (opts.txPeriod !== undefined) { state.settings.transactionPeriodFilter = opts.txPeriod; changedSubState = true; }
    if (opts.planTab !== undefined) { state.settings.planningTab = opts.planTab; changedSubState = true; }
    if (opts.settingsSection !== undefined) { state.settings.settingsSection = opts.settingsSection; changedSubState = true; }
    if (changedSubState && typeof persistViewOnly === 'function') persistViewOnly();
  }
  if (opts.taxSeg !== undefined && state) {
    state.taxSeg = opts.taxSeg;
    changedSubState = true;
  }
  const after = captureNavContext();
  after.view = targetView;
  if (!opts.skipHistory && !sameNavContext(before, after)) {
    pushViewHistory(before);
  }
  if (opts.clearSearch && q('globalSearch')) q('globalSearch').value = '';
  setView(targetView, opts.focus !== false, true, { skipHistory: true });
  if (opts.scrollToId) {
    requestAnimationFrame(() => {
      const target = document.getElementById(opts.scrollToId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}

function activeModules() {
  return modules.filter(([id]) => id === 'home' || id === 'settings' || state?.settings?.activeModules?.[id] !== false);
}

function moduleIcon(id) {
  const path = moduleDefinitions.find(m => m.id === id)?.icon || 'M4 6h16M4 12h16M4 18h16';
  return `<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

function navigationButton(id, label, compact = false, rich = false) {
  const count = compact ? '' : countFor(id);
  const def = moduleDefinitions.find(m => m.id === id);
  const titleAttr = compact ? '' : ` title="${escapeHtml(label)}${def?.shortcut ? ` (G ${def.shortcut.toUpperCase()})` : ''}"`;
  if (rich) {
    const desc = def?.description || '';
    return `<button type="button" data-view="${id}" class="module-tile ${activeView === id ? 'active' : ''}" ${activeView === id ? 'aria-current="page"' : ''}>
      <span class="module-tile-icon">${moduleIcon(id)}</span>
      <span class="module-tile-copy"><span class="nav-label">${label}</span><span class="module-tile-desc">${escapeHtml(desc)}</span></span>
      <span class="nav-count" ${count ? '' : 'hidden'}>${count}</span>
    </button>`;
  }
  return `<button type="button" data-view="${id}" class="${activeView === id ? 'active' : ''}" ${activeView === id ? 'aria-current="page"' : ''}${titleAttr}>${moduleIcon(id)}<span class="nav-label">${label}</span>${compact ? '' : `<span class="nav-count" ${count ? '' : 'hidden'}>${count}</span>`}</button>`;
}

let navigationModulesKey = '';
function renderNav() {
  const enabled = activeModules();
  const modulesKey = enabled.map(([id]) => id).join('|');
  const shortcuts = enabled.filter(([id]) => ['home', 'transactions', 'assets', 'tax'].includes(id));
  if (modulesKey !== navigationModulesKey) {
    navigationModulesKey = modulesKey;
    const groups = [...new Set(moduleDefinitions.map(m => m.group))];
    q('nav').innerHTML = groups.map(group => {
      const entries = enabled.filter(([id]) => moduleDefinitions.find(m => m.id === id).group === group);
      return entries.length ? `<div class="nav-group"><div class="nav-group-label">${group}</div>${entries.map(([id, label]) => navigationButton(id, label)).join('')}</div>` : '';
    }).join('');
    q('mobileNav').innerHTML = shortcuts.map(([id, label]) => navigationButton(id, label, true)).join('') +
      `<button id="moreNavBtn" type="button" aria-haspopup="dialog" class="${shortcuts.some(([id]) => id === activeView) ? '' : 'active'}">${moduleIcon('more')}<span class="nav-label">More</span></button>`;
    q('moduleMenuItems').innerHTML = groups.map(group => {
      const entries = enabled.filter(([id]) => moduleDefinitions.find(m => m.id === id).group === group);
      return entries.length
        ? `<div class="module-menu-group"><div class="module-menu-group-label">${group}</div><div class="module-menu-group-grid">${entries.map(([id, label]) => navigationButton(id, label, false, true)).join('')}</div></div>`
        : '';
    }).join('');
    document.querySelectorAll('[data-view]').forEach(button => {
      button.onclick = () => setView(button.dataset.view, true);
    });
    q('moreNavBtn').onclick = () => q('moduleMenu').showModal();
  }
  const counts = new Map(enabled.map(([id]) => [id, countFor(id)]));
  document.querySelectorAll('#nav [data-view], #mobileNav [data-view], #moduleMenuItems [data-view]').forEach(button => {
    const active = button.dataset.view === activeView;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    const badge = button.querySelector('.nav-count');
    if (badge) {
      const count = counts.get(button.dataset.view) || '';
      if (badge.textContent !== count) badge.textContent = count;
      badge.hidden = !count;
    }
  });
  q('moreNavBtn')?.classList.toggle('active', !shortcuts.some(([id]) => id === activeView));
}

function setView(view, focus = false, forceSubRender = false, navOpts = {}) {
  const isKnownModule = moduleDefinitions.some(m => m.id === view);
  if (isKnownModule && view !== 'home' && view !== 'settings' && state?.settings?.activeModules && state.settings.activeModules[view] === false) {
    // If the user explicitly clicked a hub tab or link to a module that was toggled off in an older state, re-enable it automatically so navigation never silently fails.
    state.settings.activeModules[view] = true;
    navigationModulesKey = '';
  }
  const destination = isKnownModule ? view : 'home';
  const hadRenderedView = Boolean(q('view')?.dataset?.module);
  if (!forceSubRender && focus && q('view').dataset.module === destination && !q('globalSearch').value.trim()) {
    q('moduleMenu').close();
    q('workspaceActions').open = false;
    if (focus) q('view').focus({ preventScroll: true });
    return;
  }
  if (!navOpts.skipHistory && hadRenderedView && activeView && activeView !== destination) {
    pushViewHistory(captureNavContext());
  }
  activeView = destination;
  recordRecentView(destination);
  if (typeof _txRenderLimit !== "undefined") _txRenderLimit = 120;
  const mod = moduleDefinitions.find(m => m.id === activeView);
  q('globalSearch').value = '';
  q('viewTitle').textContent = mod.label;
  q('viewSubtitle').textContent = mod.description;
  q('view').setAttribute('aria-label', mod.label);
  q('view').dataset.module = activeView;
  q('periodBadgeLabel').textContent = 'AY ' + (state?.settings?.taxYear || currentTaxYear());
  q('periodBadge').onclick = e => {
    e.stopPropagation();
    const isOpen = q('taxYearMenu').classList.toggle('open');
    q('periodBadge').setAttribute('aria-expanded', String(isOpen));
    if (isOpen) renderTaxYearMenu();
  };
  q('moduleMenu').close();
  q('workspaceActions').open = false;
  updateBackButton();
  renderTaxYearMenuActive();
  renderNav();
  render();
  q('view').scrollTop = 0;
  if (focus) q('view').focus({ preventScroll: true });
}

/* ── COMPACT DESKTOP SIDEBAR ── */
function applySidebarToggleState() {
  const isCompact = document.documentElement.getAttribute('data-sidebar') === 'compact';
  const btn = q('sidebarToggleBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(isCompact));
    btn.setAttribute('aria-label', isCompact ? 'Expand sidebar' : 'Collapse sidebar');
    btn.title = isCompact ? 'Expand sidebar ([)' : 'Collapse sidebar ([)';
  }
}

function toggleSidebarCompact() {
  const isCompact = document.documentElement.getAttribute('data-sidebar') === 'compact';
  if (isCompact) {
    document.documentElement.removeAttribute('data-sidebar');
    try { localStorage.removeItem(SIDEBAR_KEY); } catch (_) {}
  } else {
    document.documentElement.setAttribute('data-sidebar', 'compact');
    try { localStorage.setItem(SIDEBAR_KEY, 'compact'); } catch (_) {}
  }
  applySidebarToggleState();
  requestAnimationFrame(() => { if (typeof drawCharts === 'function') drawCharts(); });
}

/* ── FLOATING COMMAND PALETTE (Ctrl+K) ── */
let _paletteItems = [];
let _paletteIndex = 0;

function buildPaletteEntries(rawQuery) {
  const raw = String(rawQuery || '').trim();
  const stripped = raw.startsWith('>') ? raw.slice(1).trim() : raw;
  const query = stripped.toLowerCase();
  const commandOnly = raw.startsWith('>');
  const sections = [];

  // 1. Live Quick-Log transaction parser
  const parsed = (!commandOnly && typeof parseQuickCommand === 'function') ? parseQuickCommand(raw) : null;
  if (parsed?.kind === 'quickTx') {
    const qTx = parsed.tx;
    sections.push({
      label: 'Instant Quick-Log',
      items: [{
        kind: 'quickTx',
        tx: qTx,
        title: `${qTx.type === 'income' ? 'Log Income' : 'Log Expense'}: ${qTx.name}`,
        sub: `${money(qTx.amount)} · ${qTx.category || 'Uncategorized'} · ${qTx.accountName} · ${qTx.date}`,
        badge: qTx.type === 'income' ? '+' + money(qTx.amount) : '−' + money(qTx.amount),
        badgeTone: qTx.type === 'income' ? 'positive' : 'negative',
        icon: 'M12 5v14M5 12h14',
      }],
    });
  }

  // 2. Recent destinations (when query is empty)
  if (!query && !commandOnly) {
    const recents = recentViews
      .filter(id => id !== activeView)
      .map(id => moduleDefinitions.find(m => m.id === id))
      .filter(Boolean)
      .slice(0, 4);
    if (recents.length) {
      sections.push({
        label: 'Recent destinations',
        items: recents.map(m => ({
          kind: 'action',
          action: `view:${m.id}`,
          title: m.label,
          sub: m.description,
          shortcut: m.shortcut ? `G ${m.shortcut.toUpperCase()}` : '',
          icon: m.icon,
        })),
      });
    }
  }

  // 3. Workspace quick actions
  const isNative = typeof window !== 'undefined' && Boolean(window.flutter_inappwebview);
  const canUndo = typeof historyStack !== 'undefined' && historyStack.length > 0;
  const isDark = document.documentElement?.getAttribute('data-theme') === 'dark';
  const isPriv = typeof isPrivacyMode === 'function' && isPrivacyMode();
  const isCompact = document.documentElement?.getAttribute('data-sidebar') === 'compact';

  const allActions = [
    { kind: 'action', action: 'add:expense', title: 'Add Expense', sub: 'Log a new expense transaction', icon: 'M12 5v14M5 12h14', keywords: 'new spend cost transaction' },
    { kind: 'action', action: 'add:income', title: 'Add Income', sub: 'Log a new income transaction', icon: 'M12 5v14M5 12h14', keywords: 'new earning revenue' },
    { kind: 'action', action: 'add:salary', title: 'Add Salary Record', sub: 'Record monthly payslip & TDS', icon: 'M4 7h16v13H4ZM8 7V3h8v4', keywords: 'payslip payroll' },
    { kind: 'action', action: 'add:investments', title: 'Add Investment', sub: 'Sanchayapatra, DPS, FDR, Mutual Fund, PF', icon: 'M3 17 9 11l4 4 8-11', keywords: 'dps fdr savings' },
    { kind: 'action', action: 'add:goals', title: 'Add Financial Goal', sub: 'Set a savings target & milestone', icon: 'M4 21V3m0 1h15l-3 5 3 5H4', keywords: 'target planning' },
    { kind: 'action', action: 'cmd:theme', title: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme', sub: 'Toggle workspace color appearance', icon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z', keywords: 'dark light mode appearance' },
    { kind: 'action', action: 'cmd:privacy', title: isPriv ? 'Disable Privacy Blur' : 'Enable Privacy Blur', sub: 'Mask or reveal all BDT currency amounts', shortcut: 'Ctrl+B', icon: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z', keywords: 'hide mask blur amount' },
    { kind: 'action', action: 'cmd:undo', title: canUndo ? `Undo Last Change (${historyStack.length})` : 'Undo Last Change', sub: canUndo ? 'Revert the most recent record edit' : 'No recent edits to undo', shortcut: 'Ctrl+Z', icon: 'M3 7v6h6M3 13a9 9 0 1 0 3-6.7L3 9', disabled: !canUndo, keywords: 'revert back' },
    { kind: 'action', action: 'cmd:cloneSalary', title: 'Quick Clone Last Month Salary', sub: 'Generate next month salary from previous record', icon: 'M8 8h12v12H8ZM4 4h12v4', keywords: 'duplicate payslip' },
    { kind: 'action', action: 'cmd:sidebar', title: isCompact ? 'Expand Sidebar' : 'Collapse Sidebar', sub: 'Toggle compact desktop navigation rail', shortcut: '[', icon: 'M3 4h18v16H3ZM9 4v16', keywords: 'rail compact narrow' },
    { kind: 'action', action: 'cmd:exportHtml', title: 'Export Portable HTML', sub: 'Download a standalone single-file HTML backup', icon: 'M12 3v12m-4-4 4 4 4-4M4 19h16', keywords: 'backup save download' },
    { kind: 'action', action: 'cmd:exportJson', title: 'Export JSON Backup', sub: 'Download raw JSON data snapshot', icon: 'M12 3v12m-4-4 4 4 4-4M4 19h16', keywords: 'json data' },
    { kind: 'action', action: 'cmd:shortcuts', title: 'Keyboard Shortcuts Guide', sub: 'View all keyboard shortcuts and chords', shortcut: '?', icon: 'M12 18h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', keywords: 'help keys hotkeys' },
  ];
  if (isNative) {
    allActions.unshift(
      { kind: 'action', action: 'cmd:syncNow', title: 'Sync Now (Conduit)', sub: 'Synchronize workspace with Conduit folder', icon: 'M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3', keywords: 'conduit cloud folder' },
      { kind: 'action', action: 'cmd:safetyVault', title: 'Open Safety & Restore Vault', sub: 'Inspect local backups and restore points', icon: 'M12 3 4 7v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V7l-8-4Z', keywords: 'backup restore vault' },
    );
  }
  const filteredActions = allActions.filter(a => {
    if (!query) return !a.disabled;
    const hay = `${a.title} ${a.sub} ${a.keywords || ''}`.toLowerCase();
    return hay.includes(query);
  });
  if (filteredActions.length) {
    sections.push({ label: 'Actions', items: query ? filteredActions : filteredActions.slice(0, 7) });
  }

  // 4. Modules
  const enabledIds = new Set(activeModules().map(([id]) => id));
  const filteredMods = moduleDefinitions
    .filter(m => enabledIds.has(m.id))
    .filter(m => !query || `${m.label} ${m.description} ${m.group}`.toLowerCase().includes(query))
    .map(m => ({
      kind: 'action',
      action: `view:${m.id}`,
      title: m.label,
      sub: m.description,
      shortcut: m.shortcut ? `G ${m.shortcut.toUpperCase()}` : '',
      icon: m.icon,
      isCurrent: m.id === activeView,
    }));
  if (filteredMods.length) {
    sections.push({ label: 'Jump to module', items: filteredMods });
  }

  // 5. Matching records (live search inside palette without replacing page!)
  if (!commandOnly && query.length >= 2 && typeof searchRecords === 'function') {
    const matches = searchRecords(query).slice(0, 6);
    if (matches.length) {
      const editableTables = new Set(['transactions', 'salary', 'assets', 'liabilities', 'investments', 'taxPayments', 'goals']);
      sections.push({
        label: 'Matching records',
        items: matches.map(res => {
          const row = res.row;
          const title = row.name || row.fileName || row.type || row.id || 'Untitled';
          const amt = row.amount ?? row.currentValue ?? row.balance ?? row.principal ?? row.gross ?? row.target;
          const date = row.date || row.startDate || row.acquiredDate || row.targetDate || '';
          const canEdit = editableTables.has(res.key) && row.id;
          return {
            kind: 'record',
            view: res.view,
            editKey: canEdit ? `${res.key}:${row.id}` : '',
            title,
            sub: [res.label, row.category || row.type, date].filter(Boolean).join(' · '),
            badge: amt !== undefined && amt !== '' ? money(amt) : '',
            icon: moduleDefinitions.find(m => m.id === res.view)?.icon || 'M4 6h16M4 12h16M4 18h16',
          };
        }),
      });
    }
  }

  return sections;
}

function renderCommandPalette(rawQuery = '') {
  const listEl = q('cmdPaletteList');
  if (!listEl) return;
  const sections = buildPaletteEntries(rawQuery);
  _paletteItems = [];
  let html = '';

  sections.forEach(sec => {
    html += `<div class="cmd-palette-group-label">${escapeHtml(sec.label)}</div>`;
    sec.items.forEach(item => {
      const idx = _paletteItems.length;
      _paletteItems.push(item);
      const isActive = idx === _paletteIndex;
      const badgeHtml = item.badge
        ? `<span class="cmd-item-badge ${item.badgeTone || ''}">${escapeHtml(item.badge)}</span>`
        : item.shortcut
          ? `<kbd class="cmd-item-kbd">${escapeHtml(item.shortcut)}</kbd>`
          : item.isCurrent
            ? `<span class="cmd-item-current">Current</span>`
            : '';
      html += `
        <button type="button" class="cmd-palette-item ${isActive ? 'active' : ''}${item.kind === 'quickTx' ? ' is-quicktx' : ''}" role="option" aria-selected="${isActive ? 'true' : 'false'}" data-cmd-idx="${idx}" ${item.disabled ? 'disabled' : ''}>
          <span class="cmd-item-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${item.icon}"/></svg></span>
          <span class="cmd-item-copy">
            <span class="cmd-item-title">${escapeHtml(item.title)}</span>
            <span class="cmd-item-sub">${escapeHtml(item.sub)}</span>
          </span>
          ${badgeHtml}
        </button>`;
    });
  });

  if (!_paletteItems.length) {
    html = `<div class="cmd-palette-empty">No matching commands or records. Try typing <code>+ 500 lunch</code> to quick-log an expense or <code>&gt; theme</code>.</div>`;
  }
  if (_paletteIndex >= _paletteItems.length) _paletteIndex = 0;

  listEl.innerHTML = html;
  listEl.querySelectorAll('[data-cmd-idx]').forEach(btn => {
    btn.onmouseenter = () => {
      const idx = Number(btn.dataset.cmdIdx);
      if (idx !== _paletteIndex) {
        _paletteIndex = idx;
        syncPaletteActiveItem();
      }
    };
    btn.onclick = () => {
      const idx = Number(btn.dataset.cmdIdx);
      const item = _paletteItems[idx];
      if (item && !item.disabled) executePaletteEntry(item);
    };
  });
}

function syncPaletteActiveItem() {
  const listEl = q('cmdPaletteList');
  if (!listEl) return;
  listEl.querySelectorAll('[data-cmd-idx]').forEach(btn => {
    const active = Number(btn.dataset.cmdIdx) === _paletteIndex;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    if (active) btn.scrollIntoView({ block: 'nearest' });
  });
}

function executePaletteEntry(item) {
  closeCommandPalette();
  if (!item) return;
  if (item.kind === 'quickTx') {
    if (typeof executeQuickLogTx === 'function') executeQuickLogTx(item.tx);
    return;
  }
  if (item.kind === 'record') {
    setView(item.view, true);
    if (item.editKey && typeof openForm === 'function') {
      const [type, recId] = item.editKey.split(':');
      openForm(type, recId);
    }
    return;
  }
  if (item.kind === 'action' && typeof executePaletteCommand === 'function') {
    executePaletteCommand(item.action);
  }
}

function openCommandPalette(initialValue = '') {
  const dlg = q('cmdPalette');
  const inp = q('cmdPaletteInput');
  if (!dlg || !inp) return;
  if (typeof isWorkspaceLocked === 'function' && isWorkspaceLocked()) return;
  if (q('moduleMenu')?.open) q('moduleMenu').close();
  if (q('workspaceActions')) q('workspaceActions').open = false;
  if (q('shortcutsModal')?.open) q('shortcutsModal').close();
  _paletteIndex = 0;
  inp.value = initialValue;
  renderCommandPalette(initialValue);
  if (!dlg.open) dlg.showModal();
  requestAnimationFrame(() => {
    inp.focus({ preventScroll: true });
    inp.select?.();
  });
}

function closeCommandPalette() {
  const dlg = q('cmdPalette');
  if (dlg?.open) dlg.close();
}

/* ── KEYBOARD SHORTCUTS GUIDE MODAL (?) ── */
function renderShortcutsModal() {
  const body = q('shortcutsModalBody');
  if (!body) return;
  const groups = [
    {
      title: 'Navigation',
      rows: [
        ['Ctrl+K', 'Open Command Palette'],
        ['Alt+←', 'Back to previous view'],
        ['/', 'Focus inline search bar'],
        ['[', 'Toggle compact desktop sidebar'],
        ['?', 'Open this shortcuts guide'],
      ],
    },
    {
      title: 'Workspace Actions',
      rows: [
        ['Ctrl+B', 'Toggle privacy blur mode'],
        ['Ctrl+Z', 'Undo last record change'],
        ['Esc', 'Close dialog / drawer / clear search'],
      ],
    },
    {
      title: 'Go To Module (press G then key)',
      rows: [
        ['G O', 'Overview'],
        ['G T', 'Transactions'],
        ['G B', 'Budgets'],
        ['G S', 'Salary'],
        ['G A', 'Assets'],
        ['G I', 'Investments'],
        ['G L', 'Liabilities'],
        ['G X', 'Tax Center'],
        ['G P', 'Planning'],
        ['G R', 'Reports'],
        ['G ,', 'Settings'],
      ],
    },
    {
      title: 'Quick-Log Syntax (in Palette or Search)',
      rows: [
        ['- 450 lunch', 'Log BDT 450 expense'],
        ['+ 25000 freelance', 'Log BDT 25,000 income'],
        ['> theme', 'Filter workspace commands'],
      ],
    },
  ];
  body.innerHTML = `<div class="shortcuts-grid">${groups.map(g => `
    <div class="shortcuts-group">
      <h3>${escapeHtml(g.title)}</h3>
      <div class="shortcuts-list">
        ${g.rows.map(([keys, desc]) => `
          <div class="shortcut-row">
            <span>${escapeHtml(desc)}</span>
            <span class="shortcut-keys">${keys.split(' ').map(k => `<kbd>${escapeHtml(k)}</kbd>`).join('')}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('')}</div>`;
}

function openShortcutsModal() {
  const dlg = q('shortcutsModal');
  if (!dlg) return;
  if (typeof isWorkspaceLocked === 'function' && isWorkspaceLocked()) return;
  closeCommandPalette();
  if (q('workspaceActions')) q('workspaceActions').open = false;
  renderShortcutsModal();
  if (!dlg.open) dlg.showModal();
}

function closeShortcutsModal() {
  const dlg = q('shortcutsModal');
  if (dlg?.open) dlg.close();
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

function initializeWorkspace() {
  loadRecentViews();
  applySidebarToggleState();
  updateBackButton();

  if (q('sidebarToggleBtn')) q('sidebarToggleBtn').onclick = toggleSidebarCompact;
  if (q('navBackBtn')) q('navBackBtn').onclick = navigateBack;
  if (q('cmdPaletteTrigger')) q('cmdPaletteTrigger').onclick = () => openCommandPalette('');
  if (q('sidebarCmdHint')) q('sidebarCmdHint').onclick = () => openCommandPalette('');
  if (q('sidebarHelpHint')) q('sidebarHelpHint').onclick = openShortcutsModal;
  if (q('menuShortcutsBtn')) q('menuShortcutsBtn').onclick = openShortcutsModal;
  if (q('moduleMenuCmdBtn')) q('moduleMenuCmdBtn').onclick = () => openCommandPalette('');

  // Command palette dialog wiring
  const paletteDlg = q('cmdPalette');
  const paletteInp = q('cmdPaletteInput');
  if (q('cmdPaletteClose')) q('cmdPaletteClose').onclick = closeCommandPalette;
  if (paletteDlg) {
    paletteDlg.addEventListener('click', e => {
      if (e.target === paletteDlg) closeCommandPalette();
    });
  }
  if (paletteInp) {
    paletteInp.addEventListener('input', () => {
      _paletteIndex = 0;
      renderCommandPalette(paletteInp.value);
    });
    paletteInp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (_paletteItems.length) {
          _paletteIndex = (_paletteIndex + 1) % _paletteItems.length;
          syncPaletteActiveItem();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (_paletteItems.length) {
          _paletteIndex = (_paletteIndex - 1 + _paletteItems.length) % _paletteItems.length;
          syncPaletteActiveItem();
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        if (_paletteItems.length) { _paletteIndex = 0; syncPaletteActiveItem(); }
      } else if (e.key === 'End') {
        e.preventDefault();
        if (_paletteItems.length) { _paletteIndex = _paletteItems.length - 1; syncPaletteActiveItem(); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = _paletteItems[_paletteIndex];
        if (item && !item.disabled) executePaletteEntry(item);
      }
    });
  }

  // Shortcuts modal wiring
  const shortcutsDlg = q('shortcutsModal');
  if (q('shortcutsModalClose')) q('shortcutsModalClose').onclick = closeShortcutsModal;
  if (q('shortcutsModalDone')) q('shortcutsModalDone').onclick = closeShortcutsModal;
  if (shortcutsDlg) {
    shortcutsDlg.addEventListener('click', e => {
      if (e.target === shortcutsDlg) closeShortcutsModal();
    });
  }

  q('closeModuleMenu').onclick = () => q('moduleMenu').close();
  q('moduleMenu').addEventListener('click', e => {
    if (e.target === q('moduleMenu')) q('moduleMenu').close();
  });
  document.addEventListener('click', e => {
    if (q('workspaceActions') && !q('workspaceActions').contains(e.target)) q('workspaceActions').open = false;
  });
  new MutationObserver(() => {
    q('periodBadge').setAttribute('aria-expanded', String(q('taxYearMenu').classList.contains('open')));
  }).observe(q('taxYearMenu'), { attributes: true, attributeFilter: ['class'] });

  let formTrigger = null;
  const drawer = q('drawer');
  const focusable = () => [...drawer.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')]
    .filter(el => !el.disabled && el.getClientRects().length);
  new MutationObserver(() => {
    const open = drawer.classList.contains('open');
    document.querySelector('.app').inert = open;
    q('mobileNav').inert = open;
    if (open) {
      formTrigger = document.activeElement;
      (focusable()[0] || drawer.querySelector('.drawer-panel')).focus();
    } else if (formTrigger?.isConnected) {
      formTrigger.focus();
      formTrigger = null;
    }
  }).observe(drawer, { attributes: true, attributeFilter: ['class'] });

  // G-chord navigation state
  let gChordPending = false;
  let gChordTimer = 0;
  function clearGChord() {
    gChordPending = false;
    clearTimeout(gChordTimer);
  }

  document.addEventListener('keydown', e => {
    if (typeof isWorkspaceLocked === 'function' && isWorkspaceLocked()) return;
    const anyModalOpen = Boolean(q('cmdPalette')?.open || q('shortcutsModal')?.open || q('appModal')?.open || q('moduleMenu')?.open);
    const drawerOpen = drawer.classList.contains('open');

    // Ctrl/Cmd+K -> Toggle floating Command Palette
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !drawerOpen && !q('appModal')?.open) {
      e.preventDefault();
      clearGChord();
      if (q('cmdPalette')?.open) closeCommandPalette();
      else openCommandPalette('');
      return;
    }

    // Ctrl/Cmd+B -> Toggle privacy blur
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !drawerOpen) {
      e.preventDefault();
      clearGChord();
      if (typeof togglePrivacyMode === 'function') togglePrivacyMode();
      return;
    }

    // Alt+Left -> Back navigation
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft' && !drawerOpen && !anyModalOpen) {
      if (viewHistoryStack.length) {
        e.preventDefault();
        clearGChord();
        navigateBack();
      }
      return;
    }

    if (e.key === 'Escape') {
      clearGChord();
      if (q('cmdPalette')?.open) { closeCommandPalette(); return; }
      if (q('shortcutsModal')?.open) { closeShortcutsModal(); return; }
      if (drawerOpen) closeDrawer();
      if (q('workspaceActions')) q('workspaceActions').open = false;
      if (document.activeElement === q('globalSearch') && q('globalSearch').value) {
        clearSearch();
      }
      return;
    }

    if (e.key === 'Tab' && drawerOpen) {
      const items = focusable(), first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      return;
    }

    // Non-modifier shortcuts when no input/modal/drawer is active
    if (e.ctrlKey || e.metaKey || e.altKey || drawerOpen || anyModalOpen || isEditableTarget(e.target)) {
      return;
    }

    const key = e.key.toLowerCase();

    if (gChordPending) {
      clearGChord();
      const target = key === 'h'
        ? moduleDefinitions.find(m => m.id === 'home')
        : moduleDefinitions.find(m => m.shortcut === key);
      if (target) {
        e.preventDefault();
        setView(target.id, true);
      }
      return;
    }

    if (e.key === '?') {
      e.preventDefault();
      openShortcutsModal();
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      q('globalSearch')?.focus();
      q('globalSearch')?.select?.();
      return;
    }

    if (e.key === '[') {
      e.preventDefault();
      toggleSidebarCompact();
      return;
    }

    if (key === 'g') {
      gChordPending = true;
      clearTimeout(gChordTimer);
      gChordTimer = setTimeout(clearGChord, 900);
    }
  });
}
