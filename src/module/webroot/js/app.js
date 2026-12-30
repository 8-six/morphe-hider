import { appearance, changeAppearance, colorOf, readWallpaperColors } from './appearance.js';
import { icon } from './icons.js';
import { logView } from './log.js';
import {
  changeApp,
  changeSetting,
  checkUpdate,
  forgetLogs,
  installUpdate,
  isAvailable,
  load,
  parse,
  preload,
  readStatus,
  run,
} from './module.js';
import { PALETTES } from './palettes.js';
import { confirm, fade, goBack, openTab, push, quiet, start } from './router.js';
import {
  actionItem,
  chip,
  el,
  group,
  iconButton,
  item,
  itemText,
  segments,
  snackbar,
  subheader,
  switchButton,
  warning,
} from './ui.js';

const $ = (id) => document.getElementById(id);

const TABS = [
  { screen: 'home', name: 'Home', icon: 'home' },
  { screen: 'apps', name: 'Apps', icon: 'apps' },
  { screen: 'log', name: 'Log', icon: 'description' },
  { screen: 'settings', name: 'Settings', icon: 'settings' },
];

const SCREENS = {
  home: drawHome,
  apps: drawApps,
  app: drawApp,
  log: drawLog,
  settings: drawSettings,
  report: drawReport,
};

let status;
let logOptions = { old: false, problemsOnly: false };
let statusListeners = [];
let update = { busy: false, text: '' };

/** Runs an action and shows its error, if any. */
async function attempt(action) {
  try {
    await action();
  } catch (error) {
    snackbar(error.message);
  }
}

/** Runs now and again whenever the status changes, until another screen opens. */
function onStatus(listener) {
  statusListeners.push(listener);
  listener();
}

const refreshStatus = async () => setStatus(await readStatus());

function setStatus(value) {
  status = value;
  statusListeners.forEach((listener) => listener());
  drawReboot();
}

function drawReboot() {
  $('reboot').hidden = !status.updated;
}

function draw(route) {
  statusListeners = [];
  const isTab = TABS.some(({ screen }) => screen === route.screen);

  document.body.classList.toggle('with-nav', isTab);
  document.body.classList.remove('small-title');
  for (const button of $('nav').children) {
    button.setAttribute('aria-current', button.dataset.screen === route.screen ? 'page' : 'false');
  }

  SCREENS[route.screen](route);
}

function drawPage({ title, actions = [] }, ...content) {
  const isTab = document.body.classList.contains('with-nav');
  const headline = el('h1', {}, title);

  $('app-bar').replaceChildren(
    ...(isTab ? [] : [iconButton('arrow_back', 'Back', goBack)]),
    el('span', { className: 'app-bar-title', 'aria-hidden': true }, title),
    ...actions,
  );
  $('page').replaceChildren(el('div', {}, el('div', { className: 'headline' }, headline), ...content));

  headlineObserver.disconnect();
  headlineObserver.observe(headline);
}

const headlineObserver = new IntersectionObserver(
  ([entry]) => $('app-bar').classList.toggle('scrolled', !entry.isIntersecting),
  { rootMargin: '-80px 0px 0px' },
);

const loading = () => el('div', { className: 'loading', role: 'progressbar', 'aria-label': 'Loading' });

function askReboot() {
  confirm({
    name: 'restart_alt',
    title: 'Reboot now?',
    text: 'Unsaved work in other apps will be lost.',
    action: 'Reboot',
    onconfirm: () => attempt(() => run('reboot')),
  });
}

const PATCHES = {
  nomount: 'Patched, without a mount',
  mount: 'Patched, with a mount that other apps can see',
  none: 'Not patched now',
};

const findApp = (id) => status.apps.find((app) => app.id === id);
const patchText = ({ patch, problem }) => (problem ? `Not patched: ${problem}` : PATCHES[patch]);

function listText(app) {
  if (app.hidden) return 'Not in the module list';
  if (app.blocked) return 'In the list, because the module is off in the manager';
  return 'In the module list';
}

const changeHide = async (value) => setStatus(await changeSetting('hide', value));
const changeWatch = async (value) => setStatus(await changeSetting('watch', value));

function drawApps() {
  const list = el('div');
  drawPage({ title: 'Apps', actions: [iconButton('open_in_new', 'Open Morphe', openMorphe)] }, hideSwitch(), list);

  let shown;
  onStatus(() => {
    const ids = status.apps.map(({ id }) => id).join();
    if (ids === shown) return;
    shown = ids;

    list.replaceChildren(
      ...(status.apps.length > 0
        ? [subheader('Patched apps'), group(...status.apps.map(appItem))]
        : [el('p', { className: 'empty' }, 'Morphe adds a module for each app that you patch with root mount.')]),
    );
  });
}

const openMorphe = () => attempt(() => run('open-morphe'));

function hideSwitch() {
  const title = el('span', { className: 'hero-title' });
  const node = switchButton(
    'hero',
    status.hide,
    changeHide,
    icon('visibility_off'),
    el(
      'span',
      { className: 'item-text' },
      title,
      el('span', { className: 'hero-detail' }, 'The apps stay patched in both cases'),
    ),
  );

  onStatus(() => {
    title.textContent = status.hide ? 'Hiding modules' : 'Not hiding modules';
    node.setAttribute('aria-checked', status.hide);
  });
  return node;
}

function appItem({ id, name }) {
  const detail = el('span', { className: 'item-detail' });
  const open = el(
    'button',
    { className: 'item-main', onclick: () => push({ screen: 'app', id }) },
    el('span', { className: 'item-text' }, el('span', { className: 'item-title' }, name), detail),
  );
  const toggle = switchButton('item-switch', findApp(id).hide, async (value) => setStatus(await changeApp(id, value)));
  toggle.setAttribute('aria-label', `Hide ${name}`);

  onStatus(() => {
    const app = findApp(id);
    if (!app) return;

    detail.textContent = app.problem ? patchText(app) : listText(app);
    detail.classList.toggle('error', Boolean(app.problem));
  });

  return el('div', { className: 'split-item' }, open, toggle);
}

function drawApp({ id }) {
  const app = findApp(id);
  if (!app) {
    drawPage({ title: 'App' }, el('p', { className: 'empty' }, 'Morphe removed this module.'));
    return;
  }

  const installed = el('span', { className: 'item-detail' }, '…');
  const patch = el('span', { className: 'item-detail' });
  const log = el('div', {}, loading());

  const state = el('span', { className: 'hero-title' });
  const mainSwitch = switchButton(
    'hero',
    app.hide,
    async (value) => setStatus(await changeApp(id, value)),
    icon('visibility_off'),
    el(
      'span',
      { className: 'item-text' },
      state,
      el('span', { className: 'hero-detail' }, 'Hide the module of this app'),
    ),
  );

  onStatus(() => {
    const now = findApp(id);
    if (!now) return;

    state.textContent = listText(now);
    patch.textContent = patchText(now);
    patch.classList.toggle('error', Boolean(now.problem));
  });

  const fact = (title, detail) =>
    el(
      'div',
      { className: 'item' },
      el('span', { className: 'item-text' }, el('span', { className: 'item-title' }, title), detail),
    );

  drawPage(
    { title: app.name, actions: [iconButton('open_in_new', 'Open Morphe', openMorphe)] },
    mainSwitch,
    subheader('App'),
    group(
      fact('Patch', patch),
      item(null, 'Patched version', app.version),
      fact('Installed version', installed),
      item(null, 'Package', id),
    ),
    subheader('Morphe log of this boot'),
    log,
  );

  attempt(async () => {
    await load(['app', id], (text) => (installed.textContent = parse(text).get('installed') || 'Not installed'));
    await load(['app-log', id], (text) => log.replaceChildren(logView(text)));
  });
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    snackbar('Copied');
  } catch {
    snackbar('Could not copy');
  }
}

const saveReport = () => attempt(async () => snackbar(`Saved to ${await run('export')}`));

function drawLog() {
  const chips = el('div', { className: 'chips' });
  const content = el('div');
  let text = '';

  const select = (options) => () => {
    const reload = options.old !== undefined && options.old !== logOptions.old;
    logOptions = { ...logOptions, ...options };
    drawChips();

    if (reload) {
      attempt(readLog);
    } else {
      drawLines();
    }
  };

  const drawChips = () => {
    const { old, problemsOnly } = logOptions;

    chips.replaceChildren(
      chip('This boot', !old, select({ old: false })),
      chip('Previous boot', old, select({ old: true })),
      chip('Problems', problemsOnly, select({ problemsOnly: !problemsOnly })),
    );
  };

  const drawLines = () =>
    content.replaceChildren(logView(text, { showSource: true, problemsOnly: logOptions.problemsOnly }));

  const readLog = () => {
    content.replaceChildren(loading());
    const { old } = logOptions;

    return load(['log', ...(old ? ['old'] : [])], (answer) => {
      if (old !== logOptions.old) return;
      text = answer;
      drawLines();
    });
  };

  drawPage(
    {
      title: 'Log',
      actions: [iconButton('content_copy', 'Copy', () => copy(text))],
    },
    chips,
    content,
  );

  drawChips();
  attempt(readLog);
}

function drawHome() {
  const content = el('div', {}, loading());
  drawPage(
    { title: 'Morphe Hider', actions: [iconButton('restart_alt', 'Reboot', askReboot)] },
    moduleState(),
    problems(),
    content,
  );
  document.body.classList.add('small-title');

  attempt(() => load(['device'], (text) => content.replaceChildren(facts(parse(text)))));
}

function moduleState() {
  const card = el('div', { className: 'hero' });

  onStatus(() => {
    const { apps, hide, watcher } = status;
    const stopped = watcher === 'stopped';
    const hidden = apps.filter((app) => app.hidden).length;

    const title = stopped ? 'Needs attention' : hide ? 'Working' : 'Off';
    const detail = stopped
      ? 'New patches stay in the list until the next boot'
      : apps.length === 0
        ? 'No modules from Morphe yet'
        : `${hidden} of ${apps.length} modules hidden`;

    card.classList.toggle('broken', stopped);
    card.replaceChildren(
      icon(stopped ? 'warning' : hide ? 'check_circle' : 'visibility'),
      el(
        'span',
        { className: 'item-text' },
        el('span', { className: 'hero-title' }, title, el('span', { className: 'badge' }, status.version)),
        el('span', { className: 'hero-detail' }, detail),
      ),
    );
  });

  return card;
}

function problems() {
  const box = el('div');

  onStatus(() => {
    const broken = status.apps.filter(({ problem }) => problem);
    box.replaceChildren(
      ...(broken.length > 0
        ? [subheader('Warnings'), group(...broken.map((app) => warning(`${app.name}. ${patchText(app)}`)))]
        : []),
    );
  });

  return box;
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function facts(device) {
  const patched = status.apps.filter(({ patch }) => patch !== 'none').length;

  return el(
    'div',
    {},
    subheader('Morphe'),
    group(
      item(null, 'Morphe', device.get('morphe.version') || 'Not installed'),
      item(null, 'Patched apps', `${patched} of ${status.apps.length} active`),
      item(null, 'NoMount', capitalize(device.get('morphe.nomount'))),
    ),

    subheader('Device'),
    group(
      item(null, 'Model', device.get('device.model')),
      item(null, 'Android', device.get('device.android')),
      item(null, 'KernelSU', device.get('device.root') || 'Unknown'),
      item(null, 'Kernel', device.get('device.kernel')),
    ),
  );
}

const THEMES = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function drawSettings() {
  const look = group();

  const change = (values) =>
    fade(() => {
      changeAppearance(values);
      drawLook();
    });

  const colorButton = (color, name) => {
    const selected = color === appearance.color;
    const style = `background: ${colorOf(color, 'primary')}; color: ${colorOf(color, 'onPrimary')}`;
    const mark = selected ? 'check' : color === 'wallpaper' ? 'wallpaper' : null;

    return el(
      'button',
      { className: 'color', role: 'radio', 'aria-checked': selected, onclick: () => change({ color }) },
      el('span', { className: 'color-sample', style }, mark ? icon(mark) : null),
      name,
    );
  };

  const drawLook = () =>
    look.replaceChildren(
      el(
        'div',
        { className: 'segments-item' },
        segments('Theme', THEMES, appearance.theme, (theme) => change({ theme })),
      ),
      el(
        'div',
        { className: 'colors', role: 'radiogroup', 'aria-label': 'Color' },
        colorButton('wallpaper', 'Material You'),
        ...Object.entries(PALETTES).map(([color, { name }]) => colorButton(color, name)),
      ),
      switchButton(
        'item',
        appearance.black,
        (black) => changeAppearance({ black }),
        itemText('Black background', 'In the dark theme'),
      ),
    );

  drawLook();
  drawPage(
    { title: 'Settings' },
    subheader('Appearance'),
    look,

    subheader('Module'),
    group(
      watchSwitch(),
      actionItem('description', 'Report', 'Copy or save it to ask for help', () => push({ screen: 'report' })),
      actionItem('delete_sweep', 'Clear logs', null, askClearLogs),
      actionItem('settings_backup_restore', 'Reset options', 'Hide all modules again', askReset),
    ),

    subheader('About'),
    group(
      actionItem('releases', 'Version', status.version, () => attempt(() => run('open', 'releases'))),
      updateItem(),
      actionItem('code', 'Source code', 'github.com/8-six/morphe-hider', () => attempt(() => run('open', 'source'))),
    ),
  );
}

function watchSwitch() {
  const node = switchButton(
    'item',
    status.watch,
    changeWatch,
    icon('autorenew'),
    itemText('Hide again after a patch', 'If off, a new patch shows the module until the next boot'),
  );

  onStatus(() => node.setAttribute('aria-checked', status.watch));
  return node;
}

/** The update continues if another screen opens, so its text is not kept in the item. */
function setUpdate(busy, text = '') {
  update = { busy, text };
  statusListeners.forEach((listener) => listener());
}

async function duringUpdate(text, action) {
  setUpdate(true, text);

  try {
    setUpdate(false, await action());
  } catch (error) {
    setUpdate(false);
    snackbar(error.message);
  }
}

function updateItem() {
  const detail = el('span', { className: 'item-detail' });

  const install = () =>
    duringUpdate('Downloading and installing', async () => {
      setStatus(await installUpdate());
    });

  const check = () =>
    duringUpdate('Checking', async () => {
      const version = await checkUpdate();
      if (!version) return 'Up to date';

      if (button.isConnected) {
        confirm({
          name: 'download',
          title: `Install ${version}?`,
          text: 'Downloads it from GitHub. The new version starts after a reboot.',
          action: 'Install',
          onconfirm: install,
        });
      }
      return `${version} is available`;
    });

  const button = el(
    'button',
    { className: 'item', onclick: check },
    icon('download'),
    el('span', { className: 'item-text' }, el('span', { className: 'item-title' }, 'Check for updates'), detail),
  );

  onStatus(() => {
    button.disabled = update.busy || status.updated;
    detail.textContent = status.updated ? 'Installed. Reboot to start it' : update.text;
  });

  return button;
}

function drawReport() {
  const content = el('div', {}, loading());
  let text = '';

  drawPage(
    {
      title: 'Report',
      actions: [iconButton('content_copy', 'Copy', () => copy(text)), iconButton('download', 'Save', saveReport)],
    },
    content,
  );

  attempt(() =>
    load(['report'], (answer) => {
      text = answer;
      content.replaceChildren(el('pre', { className: 'report' }, text));
    }),
  );
}

function askClearLogs() {
  confirm({
    name: 'delete_sweep',
    title: 'Clear logs?',
    text: 'Deletes the logs of this boot and the previous one.',
    action: 'Clear',
    onconfirm: () =>
      attempt(async () => {
        await run('clear-logs');
        forgetLogs();
        snackbar('Logs cleared');
      }),
  });
}

function askReset() {
  confirm({
    name: 'settings_backup_restore',
    title: 'Reset options?',
    text: 'Hides all modules from Morphe and turns on all options.',
    action: 'Reset',
    onconfirm: () =>
      attempt(async () => {
        await run('restore-defaults');
        await refreshStatus();
        snackbar('Options reset');
      }),
  });
}

async function main() {
  $('nav').replaceChildren(
    ...TABS.map(({ screen, name, icon: iconName }) =>
      el(
        'button',
        { 'data-screen': screen, onclick: () => openTab(screen) },
        el('span', { className: 'nav-icon' }, icon(iconName)),
        el('span', { className: 'nav-name' }, name),
      ),
    ),
  );
  $('reboot').append(icon('restart_alt'), 'Reboot');
  $('reboot').addEventListener('click', askReboot);

  if (!isAvailable()) throw new Error('Open this from the KernelSU manager.');

  await refreshStatus();
  start(draw, { screen: 'home' });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) attempt(refreshStatus);
  });
  await quiet();
  await readWallpaperColors();
  await preload();
}

main().catch((error) => $('page').replaceChildren(warning(error.message)));
