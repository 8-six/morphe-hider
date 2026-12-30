// The list of the apps from Morphe, and the screen of one app.

import { appearance } from './appearance.js';
import { icon } from './icons.js';
import { logView } from './log.js';
import { changeApp, changePatch, changeSetting, load, parse, run } from './module.js';
import { copy, drawPage, loading } from './page.js';
import { confirm, push } from './router.js';
import { attempt, compilerOf, onStatus, refreshCompiler, setStatus, status } from './status.js';
import { actionItem, chip, el, group, iconButton, itemText, snackbar, subheader, switchButton } from './ui.js';

const SEARCH_FROM = 5;

const ORDERS = {
  name: (a, b) => a.name.localeCompare(b.name),
  date: (a, b) => b.patchedAt - a.patchedAt,
  size: (a, b) => b.size - a.size,
};

const FILTERS = [
  ['all', 'All', () => true],
  ['patched', 'Patched', ({ patch }) => patch !== 'none'],
  ['unpatched', 'Unpatched', ({ patch }) => patch === 'none'],
  ['slow', 'Unoptimized', ({ id }) => compilerOf(id).known && !compilerOf(id).compiled],
  ['listed', 'Visible', ({ hidden }) => !hidden],
];

const PATCHES = {
  nomount: 'NoMount, hidden from other apps',
  mount: 'Bind mount, visible to other apps',
  none: 'Inactive, the original app is in use',
};

const CODE = {
  speed: 'Fully compiled',
  'speed-profile': 'Partly compiled',
};

/** Why Android compiled the app. A new install and a patch have the same name in Android. */
function reasonText(reason) {
  if (reason.startsWith('install')) return 'on install';
  if (reason.startsWith('boot') || reason === 'first-boot' || reason === 'ab-ota') return 'after a system update';
  return { 'bg-dexopt': 'overnight', cmdline: 'on request' }[reason];
}

function compilerText({ known, filter, compiled, reason, busy }) {
  if (busy) return 'Compiling…';
  if (!known) return 'Unknown';
  if (!compiled) return 'Not compiled, the app can be slow';
  return [CODE[filter] ?? 'Compiled', reasonText(reason)].filter(Boolean).join(' ');
}

const findApp = (id) => status.apps.find((app) => app.id === id);
const isPatched = ({ patch }) => patch !== 'none';

export const patchText = ({ patch, problem }) => problem || PATCHES[patch];
export const openMorphe = () => attempt(() => run('open-morphe'));

export const formatSize = (bytes) => {
  const megabytes = bytes / 1024 ** 2;
  if (megabytes >= 1000) return `${(megabytes / 1024).toFixed(1)} GB`;
  return `${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
};

const UNITS = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

function formatAge(time) {
  const seconds = (Date.now() - time) / 1000;
  const [unit, length] = UNITS.find((candidate) => seconds >= candidate[1]) ?? [];
  if (!unit) return 'just now';

  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.floor(seconds / length), unit);
}

/** Calls then after Android started to compile the apps. */
export function optimizeAll(then = () => {}) {
  const codes = status.apps.map(({ id }) => compilerOf(id));
  const count = codes.filter(({ known, compiled, busy }) => known && !compiled && !busy).length;

  if (count === 0) {
    snackbar(codes.some(({ busy }) => busy) ? 'Already optimizing' : 'No unoptimized apps');
    return;
  }
  confirm({
    name: 'bolt',
    title: count === 1 ? 'Optimize 1 app?' : `Optimize ${count} apps?`,
    text: 'Can take some minutes and uses more storage. You can leave this screen.',
    action: 'Optimize',
    onconfirm: () =>
      attempt(async () => {
        await run('optimize-all');
        await refreshCompiler();
        await then();
      }),
  });
}

const formatDate = (time) => new Date(time).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });

/** The manager serves the icon of each app. Shows the first letter if it has no icon. */
export function appIcon({ id, name }) {
  const box = el('span', { className: 'app-icon', 'aria-hidden': true });
  const image = el('img', { alt: '', decoding: 'async', src: `ksu://icon/${id}` });

  image.addEventListener('error', () => {
    box.classList.add('letter');
    box.replaceChildren(name.charAt(0).toUpperCase());
  });
  box.append(image);
  return box;
}

// A label, not a chip: chips are buttons in Material 3. One word, so that each app stays on one line.
const pill = (style, text) => el('span', { className: `pill ${style}` }, text);

function compilerPill({ known, compiled, busy }) {
  if (busy) return pill('', 'Optimizing');
  if (!known) return null;
  return compiled ? pill('good', 'Optimized') : pill('warn', 'Unoptimized');
}

function pills(app) {
  const patch = { nomount: ['good', 'NoMount'], mount: ['', 'Mounted'], none: [app.problem ? 'bad' : '', 'Unpatched'] }[
    app.patch
  ];

  return [
    pill(...patch),
    compilerPill(compilerOf(app.id)),
    app.blocked ? pill('', 'Disabled') : null,
    app.hidden ? null : pill('', 'Visible'),
  ].filter(Boolean);
}

// Kept while the user looks at one app.
let filter = 'all';
let query = '';

export function drawApps() {
  const items = new Map();

  const chips = el('div', { className: 'chips' });
  const list = el('div');
  const search = searchBox((text) => {
    query = text;
    drawList();
  });

  const drawChips = () =>
    chips.replaceChildren(
      ...FILTERS.map(([key, name, matches]) => [key, name, status.apps.filter(matches).length])
        .filter(([key, , count]) => key === 'all' || key === filter || count > 0)
        .map(([key, name, count]) =>
          chip(`${name} ${count}`, key === filter, () => {
            filter = key;
            drawChips();
            drawList();
          }),
        ),
    );

  const drawList = () => {
    const [, , matches] = FILTERS.find(([key]) => key === filter);
    const shown = status.apps
      .filter(matches)
      .filter(({ id, name }) => `${name} ${id}`.toLowerCase().includes(query.trim().toLowerCase()))
      .sort(ORDERS[appearance.sort] ?? ORDERS.name);

    const nodes = shown.map((app) => {
      if (!items.has(app.id)) items.set(app.id, appItem(app));
      items.get(app.id).update(app);
      return items.get(app.id).node;
    });

    const empty =
      status.apps.length > 0 ? 'No matching apps' : 'Patch an app with root mount in Morphe, and it appears here.';
    list.replaceChildren(nodes.length > 0 ? group(...nodes) : el('p', { className: 'empty' }, empty));
  };

  drawPage(
    {
      title: 'Apps',
      actions: [
        iconButton('bolt', 'Optimize all', () => optimizeAll()),
        iconButton('open_in_new', 'Open Morphe', openMorphe),
      ],
    },
    hideSwitch(),
    search,
    chips,
    list,
  );

  onStatus(() => {
    search.hidden = status.apps.length < SEARCH_FROM;
    chips.hidden = status.apps.length === 0;
    drawChips();
    drawList();
  });
  attempt(refreshCompiler);
}

function searchBox(onsearch) {
  const input = el('input', {
    type: 'search',
    value: query,
    placeholder: 'Search apps',
    'aria-label': 'Search apps',
    enterKeyHint: 'search',
    oninput: () => onsearch(input.value),
    onkeydown: (event) => event.key === 'Enter' && input.blur(),
  });
  return el('label', { className: 'search' }, icon('search'), input);
}

function hideSwitch() {
  const detail = el('span', { className: 'hero-detail' });
  const node = switchButton(
    'hero',
    status.hide,
    async (value) => setStatus(await changeSetting('hide', value)),
    icon('visibility_off'),
    el('span', { className: 'item-text' }, el('span', { className: 'hero-title' }, 'Hide modules'), detail),
  );

  onStatus(() => {
    const hidden = status.apps.filter((app) => app.hidden).length;

    detail.textContent = `${hidden} of ${status.apps.length} hidden`;
    node.setAttribute('aria-checked', status.hide);
  });
  return node;
}

function appItem(app) {
  const { id, name } = app;
  const detail = el('span', { className: 'item-detail' });
  const problem = el('span', { className: 'item-detail error two-lines' });
  const marks = el('span', { className: 'pills' });

  const open = el(
    'button',
    { className: 'item-main', onclick: () => push({ screen: 'app', id }) },
    appIcon(app),
    el(
      'span',
      { className: 'item-text' },
      el('span', { className: 'item-title' }, name),
      appearance.packages ? el('span', { className: 'item-detail one-line' }, id) : null,
      detail,
      problem,
      marks,
    ),
  );
  const toggle = switchButton('item-switch', app.hide, async (value) => setStatus(await changeApp(id, value)));
  toggle.setAttribute('aria-label', `Hide ${name}`);

  return {
    node: el('div', { className: 'split-item' }, open, toggle),

    update(now) {
      detail.textContent = [
        now.version,
        now.size > 0 ? formatSize(now.size) : null,
        now.patchedAt > 0 ? formatAge(now.patchedAt) : null,
      ]
        .filter(Boolean)
        .join(' · ');
      problem.textContent = now.problem;
      marks.replaceChildren(...pills(now));
      toggle.setAttribute('aria-checked', now.hide);
    },
  };
}

const quickAction = (name, label, onclick) =>
  el('button', { className: 'quick', onclick }, el('span', { className: 'quick-icon' }, icon(name)), label);

export function drawApp({ id }) {
  const app = findApp(id);
  if (!app) {
    drawPage({ title: 'App details' }, el('p', { className: 'empty' }, 'This app has no module now.'));
    return;
  }

  const marks = el('div', { className: 'pills' });
  const facts = el('div', {}, loading());
  const log = el('div', {}, loading());
  let logText = '';

  const use = (action, done) => () =>
    attempt(async () => {
      await run('use', action, id);
      if (done) snackbar(done);
    });

  const hideItem = switchButton(
    'item',
    app.hide,
    async (value) => setStatus(await changeApp(id, value)),
    icon('visibility_off'),
    itemText('Hide module', 'The patch stays active'),
  );

  drawPage(
    { title: 'App details', actions: [iconButton('content_copy', 'Copy package name', () => copy(id))] },
    el(
      'div',
      { className: 'app-header' },
      appIcon(app),
      el('h2', { className: 'app-name' }, app.name),
      el('p', { className: 'app-package' }, id),
      marks,
    ),
    el(
      'div',
      { className: 'quick-actions' },
      quickAction('play_arrow', 'Open', use('open')),
      quickAction('stop_circle', 'Stop', use('stop', 'App stopped')),
      quickAction('info', 'Info', use('info')),
      quickAction('open_in_new', 'Morphe', openMorphe),
    ),
    subheader('Actions'),
    group(
      hideItem,
      optimizeItem(app),
      patchItem(app),
      actionItem('cleaning_services', 'Clear cache', 'Keeps accounts and data', use('clear-cache', 'Cache cleared')),
    ),
    subheader('Details'),
    facts,
    subheader('Log'),
    log,
    el('div', { className: 'after-log' }, group(actionItem('content_copy', 'Copy log', null, () => copy(logText)))),
  );
  document.body.classList.add('small-title');

  let details = '';
  const drawFacts = () => {
    if (details) facts.replaceChildren(factList(findApp(id) ?? app, parse(details)));
  };

  onStatus(() => {
    const now = findApp(id);
    if (!now) return;

    marks.replaceChildren(...pills(now));
    hideItem.setAttribute('aria-checked', now.hide);
    hideItem.querySelector('.item-detail').textContent = status.hide
      ? 'The patch stays active'
      : 'No effect while Hide modules is off';
    drawFacts();
  });

  attempt(async () => {
    await refreshCompiler();
    await load(['app', id], (text) => {
      details = text;
      drawFacts();
    });
    await load(['app-log', id], (text) => {
      logText = text;
      log.replaceChildren(logView(text));
    });
  });
}

function optimizeItem({ id }) {
  const detail = el('span', { className: 'item-detail' });
  const progress = loading();
  const button = el(
    'button',
    {
      className: 'item',
      onclick: () =>
        attempt(async () => {
          button.disabled = true;
          await run('use', 'optimize', id);
          await refreshCompiler();
        }),
    },
    icon('bolt'),
    el('span', { className: 'item-text' }, el('span', { className: 'item-title' }, 'Optimize'), detail, progress),
  );

  onStatus(() => {
    const code = compilerOf(id);
    const done = code.filter === 'speed';

    button.disabled = code.busy || done;
    progress.hidden = !code.busy;
    detail.textContent = code.busy
      ? 'You can leave this screen'
      : done
        ? 'Already fully compiled'
        : 'Faster, but uses more storage';
  });
  return button;
}

function patchItem({ id, name }) {
  const mark = el('span', { className: 'item-icon' });
  const title = el('span', { className: 'item-title' });
  const detail = el('span', { className: 'item-detail' });

  const change = async (patched) => {
    button.disabled = true;
    detail.textContent = 'Please wait';

    try {
      setStatus(await changePatch(id, patched));
      attempt(refreshCompiler);
      snackbar(patched ? 'Patch active' : 'Patch paused until the next reboot');
    } catch (error) {
      snackbar(error.message);
    } finally {
      draw();
    }
  };

  const ask = () => {
    if (!isPatched(findApp(id))) {
      change(true);
      return;
    }
    confirm({
      name: 'pause',
      title: 'Pause patch?',
      text: `${name} closes and stays unpatched until the next reboot. Accounts and data are kept.`,
      action: 'Pause',
      onconfirm: () => change(false),
    });
  };

  const button = el(
    'button',
    { className: 'item', onclick: ask },
    mark,
    el('span', { className: 'item-text' }, title, detail),
  );

  const draw = () => {
    const app = findApp(id);
    if (!app) return;

    const patched = isPatched(app);
    button.disabled = app.blocked && !patched;
    mark.replaceChildren(icon(patched ? 'pause' : app.problem ? 'autorenew' : 'play_arrow'));
    title.textContent = patched ? 'Pause patch' : app.problem ? 'Retry patch' : 'Resume patch';
    detail.textContent = patched
      ? 'Use the original app until the next reboot'
      : app.blocked
        ? 'Enable the module in KernelSU first'
        : 'The app closes';
  };

  onStatus(draw);
  return button;
}

function factList(app, details) {
  const code = compilerOf(app.id);
  const installed = details.get('installed');
  const differs = installed !== '' && installed !== app.version;
  const originalSize = Number(details.get('original'));

  const fact = (title, detail, problem) => {
    const node = el('div', { className: 'item' }, itemText(title, detail));
    node.querySelector('.item-detail')?.classList.toggle('error', Boolean(problem));
    return node;
  };

  return group(
    fact('Patch', patchText(app), app.problem),
    fact('Optimization', compilerText(code), code.known && !code.compiled && !code.busy),
    fact(differs ? 'Patched version' : 'Version', app.version),
    differs || !installed ? fact('Installed version', installed || 'Not installed', true) : null,
    app.patchedAt > 0 ? fact('Patched', `${formatDate(app.patchedAt)}, ${formatAge(app.patchedAt)}`) : null,
    details.get('updated') ? fact('Installed', details.get('updated')) : null,
    fact('Patched APK', formatSize(app.size)),
    originalSize > 0 ? fact('Original APK', formatSize(originalSize)) : null,
    code.size > 0 ? fact('Compiled code', formatSize(code.size)) : null,
    fact('If NoMount fails', details.get('nomount_only') === '1' ? 'Stay unpatched' : 'Use a bind mount'),
    fact('Process', details.get('running') === '1' ? 'Running' : 'Stopped'),
  );
}
