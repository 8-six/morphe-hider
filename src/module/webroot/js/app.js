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
import { attempt, forgetListeners, notify, onStatus, refreshStatus, setStatus, status } from './status.js';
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
    title: 'Reboot now?',
    text: 'Unsaved work in other apps will be lost.',
    action: 'Reboot',
    onconfirm: () => attempt(() => run('reboot')),
  });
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
    box.replaceChildren(...(broken.length > 0 ? [subheader('Warnings'), group(...broken.map(problemItem))] : []));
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

const ORDERS = [
  ['name', 'Name'],
  ['date', 'Newest'],
  ['size', 'Size'],
];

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

  const order = el('div', { className: 'segments-item' });
  const drawOrder = () =>
    order.replaceChildren(
      segments('Order of the apps', ORDERS, appearance.sort, (sort) => {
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
        itemText('Package names', 'Below the name of each app'),
      ),
    ),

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

const changeWatch = async (value) => setStatus(await changeSetting('watch', value));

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
