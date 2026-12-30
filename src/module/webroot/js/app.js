import { appIcon, drawApp, drawApps, patchText } from './apps.js';
import { appearance, changeAppearance, colorOf, readWallpaperColors } from './appearance.js';
import { icon } from './icons.js';
import { logView } from './log.js';
import {
  changeSetting,
  checkUpdate,
  forgetLogs,
  installUpdate,
  isAvailable,
  load,
  parse,
  preload,
  run,
} from './module.js';
import { copy, drawPage, loading } from './page.js';
import { PALETTES } from './palettes.js';
import { confirm, fade, openTab, push, quiet, start } from './router.js';
import {
  attempt,
  compilerOf,
  forgetListeners,
  notify,
  onStatus,
  refreshCompiler,
  refreshStatus,
  setStatus,
  status,
} from './status.js';
import { drawDiagnostics, drawStorage } from './tools.js';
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
  diagnostics: drawDiagnostics,
  storage: drawStorage,
};

const BOOTS = [
  [false, 'Current boot'],
  [true, 'Previous boot'],
];

let logOptions = { old: false, problemsOnly: false };
let update = { busy: false, text: '' };

function draw(route) {
  forgetListeners();
  const isTab = TABS.some(({ screen }) => screen === route.screen);

  document.body.classList.toggle('with-nav', isTab);
  document.body.classList.remove('small-title');
  for (const button of $('nav').children) {
    button.setAttribute('aria-current', button.dataset.screen === route.screen ? 'page' : 'false');
  }

  SCREENS[route.screen](route);
}

function askReboot() {
  confirm({
    name: 'restart_alt',
    title: 'Reboot?',
    text: 'Unsaved work will be lost.',
    action: 'Reboot',
    onconfirm: () => attempt(() => run('reboot')),
  });
}

const saveReport = () => attempt(async () => snackbar(`Saved to ${await run('export')}`));

function drawLog() {
  const boots = el('div');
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

    boots.replaceChildren(segments('Boot', BOOTS, old, (value) => select({ old: value })()));
    chips.replaceChildren(chip('Issues', problemsOnly, select({ problemsOnly: !problemsOnly })));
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
    boots,
    chips,
    content,
  );

  drawChips();
  attempt(readLog);
}

function drawHome() {
  const content = el('div', {}, loading());
  let device;
  const drawFacts = () => device && content.replaceChildren(facts(device));

  onStatus(drawFacts);
  drawPage(
    { title: 'Morphe Hider', actions: [iconButton('restart_alt', 'Reboot', askReboot)] },
    moduleState(),
    problems(),
    subheader('Tools'),
    group(
      actionItem('stethoscope', 'Diagnostics', 'Find issues and conflicts', () => push({ screen: 'diagnostics' })),
      actionItem('storage', 'Storage', 'Space that the patches use', () => push({ screen: 'storage' })),
    ),
    content,
  );
  document.body.classList.add('small-title');

  attempt(() =>
    load(['device'], (text) => {
      device = parse(text);
      drawFacts();
    }),
  );
  attempt(refreshCompiler);
}

function moduleState() {
  const card = el('div', { className: 'hero' });

  onStatus(() => {
    const { apps, hide, watcher } = status;
    const stopped = watcher === 'stopped';
    const hidden = apps.filter((app) => app.hidden).length;

    const title = stopped ? 'Auto-hide stopped' : hide ? 'Active' : 'Inactive';
    const detail = stopped
      ? 'New modules stay visible until you reboot'
      : apps.length === 0
        ? 'No patched apps'
        : `${hidden} of ${apps.length} modules hidden`;

    card.classList.toggle('broken', stopped);
    card.classList.toggle('inactive', !stopped && !hide);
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
    box.replaceChildren(...(broken.length > 0 ? [subheader('Issues'), group(...broken.map(problemItem))] : []));
  });

  return box;
}

const problemItem = (app) =>
  el(
    'button',
    { className: 'item problem', onclick: () => push({ screen: 'app', id: app.id }) },
    appIcon(app),
    itemText(app.name, patchText(app)),
  );

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function facts(device) {
  const { apps } = status;
  const patched = apps.filter(({ patch }) => patch !== 'none').length;
  const codes = apps.map(({ id }) => compilerOf(id));
  const optimized = codes.filter(({ compiled }) => compiled).length;

  return el(
    'div',
    {},
    subheader('Morphe'),
    group(
      item(null, 'Version', device.get('morphe.version') || 'Not installed'),
      item(null, 'Patched', `${patched} of ${apps.length} apps`),
      item(null, 'Optimized', codes.every(({ known }) => known) ? `${optimized} of ${apps.length} apps` : 'Checking'),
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

const ORDERS = [
  ['name', 'Name'],
  ['date', 'Date'],
  ['size', 'Size'],
];

const segmentsTitle = (text) => el('span', { className: 'segments-title', 'aria-hidden': true }, text);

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
        segmentsTitle('Theme'),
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
        itemText('Pure black', 'Dark theme only'),
      ),
    );

  const order = el('div', { className: 'segments-item' });
  const drawOrder = () =>
    order.replaceChildren(
      segmentsTitle('Sort by'),
      segments('Sort by', ORDERS, appearance.sort, (sort) => {
        changeAppearance({ sort });
        drawOrder();
      }),
    );

  drawOrder();
  drawLook();
  drawPage(
    { title: 'Settings' },
    subheader('Appearance'),
    look,

    subheader('App list'),
    group(
      order,
      switchButton(
        'item',
        appearance.packages,
        (packages) => changeAppearance({ packages }),
        itemText('Show package names'),
      ),
    ),

    subheader('Automation'),
    group(watchSwitch(), optimizeSwitch()),

    subheader('Maintenance'),
    group(
      actionItem('description', 'Report', 'Share it to get help', () => push({ screen: 'report' })),
      actionItem('delete_sweep', 'Clear logs', null, askClearLogs),
      actionItem('settings_backup_restore', 'Reset settings', 'Appearance does not change', askReset),
    ),

    subheader('About'),
    group(
      actionItem('releases', 'Version', status.version, () => attempt(() => run('open', 'releases'))),
      updateItem(),
      actionItem('code', 'Source code', 'github.com/8-six/morphe-hider', () => attempt(() => run('open', 'source'))),
    ),
  );
}

const changeWatch = async (value) => setStatus(await changeSetting('watch', value));

const changeOptimize = async (value) => setStatus(await changeSetting('optimize', value));

function optimizeSwitch() {
  const node = switchButton(
    'item',
    status.optimize,
    changeOptimize,
    icon('rocket_launch'),
    itemText('Auto-optimize', 'Compile unoptimized apps after a reboot'),
  );

  onStatus(() => node.setAttribute('aria-checked', status.optimize));
  return node;
}

function watchSwitch() {
  const node = switchButton(
    'item',
    status.watch,
    changeWatch,
    icon('autorenew'),
    itemText('Auto-hide', 'Hide new modules when Morphe patches an app'),
  );

  onStatus(() => node.setAttribute('aria-checked', status.watch));
  return node;
}

/** The update continues if another screen opens, so its text is not kept in the item. */
function setUpdate(busy, text = '') {
  update = { busy, text };
  notify();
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
    duringUpdate('Installing…', async () => {
      setStatus(await installUpdate());
    });

  const check = () =>
    duringUpdate('Checking…', async () => {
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
    text: 'Deletes the logs of the current and previous boot.',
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
    title: 'Reset settings?',
    text: 'Hides all modules, and sets the automation to its defaults.',
    action: 'Reset',
    onconfirm: () =>
      attempt(async () => {
        await run('restore-defaults');
        await refreshStatus();
        snackbar('Settings reset');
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
