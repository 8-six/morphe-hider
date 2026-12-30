// The list of the apps from Morphe, and the screen of one app.

import { appearance } from './appearance.js';
import { icon } from './icons.js';
import { logView } from './log.js';
import { changeApp, changePatch, changeSetting, load, parse, run } from './module.js';
import { copy, drawPage, loading } from './page.js';
import { confirm, push } from './router.js';
import { attempt, onStatus, setStatus, status } from './status.js';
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
  ['unpatched', 'Not patched', ({ patch }) => patch === 'none'],
  ['listed', 'In the module list', ({ hidden }) => !hidden],
];

const PATCHES = {
  nomount: 'With NoMount. Other apps cannot see a mount',
  mount: 'With a mount, which other apps can see',
  none: 'Android opens the original app',
};

const findApp = (id) => status.apps.find((app) => app.id === id);
const isPatched = ({ patch }) => patch !== 'none';

export const patchText = ({ patch, problem }) => (problem ? `Not patched: ${problem}` : PATCHES[patch]);
export const openMorphe = () => attempt(() => run('open-morphe'));

const formatSize = (bytes) => {
  const megabytes = bytes / 1024 ** 2;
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

const pill = (style, text) => el('span', { className: `pill ${style}` }, text);

function pills(app) {
  const patch = { nomount: ['good', 'NoMount'], mount: ['', 'Mount'], none: ['bad', 'Not patched'] }[app.patch];

  return [
    pill(...patch),
    app.blocked ? pill('', 'Off in the manager') : null,
    app.hidden ? null : pill('', 'In the module list'),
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
      status.apps.length > 0 ? 'No apps' : 'Morphe adds a module for each app that you patch with root mount.';
    list.replaceChildren(nodes.length > 0 ? group(...nodes) : el('p', { className: 'empty' }, empty));
  };

  drawPage(
    { title: 'Apps', actions: [iconButton('open_in_new', 'Open Morphe', openMorphe)] },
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
  const title = el('span', { className: 'hero-title' });
  const detail = el('span', { className: 'hero-detail' });
  const node = switchButton(
    'hero',
    status.hide,
    async (value) => setStatus(await changeSetting('hide', value)),
    icon('visibility_off'),
    el('span', { className: 'item-text' }, title, detail),
  );

  onStatus(() => {
    const hidden = status.apps.filter((app) => app.hidden).length;

    title.textContent = status.hide ? 'Hiding modules' : 'Not hiding modules';
    detail.textContent = `${hidden} of ${status.apps.length} modules hidden`;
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
    drawPage({ title: 'App' }, el('p', { className: 'empty' }, 'Morphe removed this module.'));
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
    itemText('Hide in the module list', 'The app stays patched'),
  );

  drawPage(
    { title: 'App', actions: [iconButton('content_copy', 'Copy the package name', () => copy(id))] },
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
      quickAction('stop_circle', 'Stop', use('stop', 'Stopped')),
      quickAction('info', 'App info', use('info')),
      quickAction('open_in_new', 'Morphe', openMorphe),
    ),
    subheader('Options'),
    group(
      hideItem,
      patchItem(app),
      actionItem(
        'cleaning_services',
        'Clear cache',
        'Keeps your account and data',
        use('clear-cache', 'Cache cleared'),
      ),
    ),
    subheader('Details'),
    facts,
    subheader('Morphe log'),
    log,
    el('div', { className: 'after-log' }, group(actionItem('content_copy', 'Copy the log', null, () => copy(logText)))),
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
      ? 'The app stays patched'
      : 'Has no effect while hiding is off in Apps';
    drawFacts();
  });

  attempt(async () => {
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

function patchItem({ id, name }) {
  const mark = el('span', { className: 'item-icon' });
  const title = el('span', { className: 'item-title' });
  const detail = el('span', { className: 'item-detail' });

  const change = async (patched) => {
    button.disabled = true;
    detail.textContent = 'Working…';

    try {
      setStatus(await changePatch(id, patched));
      snackbar(patched ? `${name} is patched` : `${name} is the original app until the next boot`);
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
      name: 'layers_clear',
      title: 'Use the original app?',
      text: `Closes ${name} and removes the patch until the next boot. Your data stays.`,
      action: 'Use',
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
    mark.replaceChildren(icon(patched ? 'layers_clear' : 'autorenew'));
    title.textContent = patched ? 'Use the original app' : 'Patch again';
    detail.textContent = patched
      ? 'Until the next boot'
      : app.blocked
        ? 'Enable the module in the manager first'
        : 'Closes the app';
  };

  onStatus(draw);
  return button;
}

function factList(app, details) {
  const installed = details.get('installed');
  const differs = installed !== '' && installed !== app.version;
  const original = Number(details.get('original'));

  const fact = (title, detail, problem) => {
    const node = el('div', { className: 'item' }, itemText(title, detail));
    node.querySelector('.item-detail')?.classList.toggle('error', Boolean(problem));
    return node;
  };

  return group(
    fact('Patch', patchText(app), app.problem),
    fact('Patched version', app.version),
    fact('Installed version', installed || 'Not installed', differs || !installed),
    app.patchedAt > 0 ? fact('Patched', `${formatDate(app.patchedAt)}, ${formatAge(app.patchedAt)}`) : null,
    details.get('updated') ? fact('Last installed', details.get('updated')) : null,
    fact(
      'Storage of the module',
      `${formatSize(app.size + original)}: ${formatSize(app.size)} patched, ${formatSize(original)} original`,
    ),
    fact('Mounts', details.get('nomount_only') === '1' ? 'Never, only NoMount' : 'Used if NoMount fails'),
    fact('State', details.get('running') === '1' ? 'Running' : 'Not running'),
  );
}
