// The Diagnostics and Storage screens.

import { appIcon, formatSize, openMorphe, optimizeAll } from './apps.js';
import { icon } from './icons.js';
import { changeSetting, load, parse, run } from './module.js';
import { drawPage, loading } from './page.js';
import { push } from './router.js';
import { attempt, compilerOf, onStatus, refreshCompiler, setStatus, status } from './status.js';
import { el, group, iconButton, item, itemText, snackbar, subheader } from './ui.js';

const MORPHE = { label: 'Open Morphe', action: openMorphe };

const CHECKS = {
  versions: {
    name: 'App versions',
    problem: 'Wrong app version',
    help: 'An update replaced the app. Restore the patched version in Morphe.',
    fix: MORPHE,
  },
  files: {
    name: 'APK files',
    problem: 'APK missing',
    help: 'The patched or original APK is missing or not readable. Patch the app again.',
    fix: MORPHE,
  },
  nomount: {
    name: 'NoMount',
    problem: 'NoMount unavailable',
    help: 'These apps can only use NoMount. Enable it, or turn off NoMount only in Morphe.',
    fix: MORPHE,
  },
  conflicts: {
    name: 'Module conflicts',
    problem: 'Module conflict',
    help: 'Another module patches the same app. Disable one of them.',
  },
  mounts: {
    name: 'Mounts in apps',
    problem: 'Patch unmounted',
    help: 'KernelSU removed the mount. Turn off Unmount modules in the profile of the app.',
  },
  rules: {
    name: 'NoMount rules',
    problem: 'Old NoMount rules',
    help: 'They point to patched APKs that do not exist now.',
    fix: { label: 'Remove', action: () => fix(() => run('remove-old-rules')) },
  },
  installed: {
    name: 'Installed apps',
    problem: 'App not installed',
    help: 'Its module still uses storage. Remove the patch in Morphe.',
    fix: MORPHE,
  },
  scripts: {
    name: 'Module scripts',
    problem: 'Outdated module',
    help: 'An older Morphe made it, without protection for system restarts. Patch the app again.',
    fix: MORPHE,
  },
  code: {
    name: 'Optimization',
    problem: 'Unoptimized apps',
    help: 'They can be slow.',
    fix: { label: 'Optimize all', action: () => optimizeAll(check) },
  },
  watcher: {
    name: 'Auto-hide',
    problem: 'Auto-hide stopped',
    help: 'New modules stay visible until you reboot.',
    fix: { label: 'Restart', action: () => fix(async () => setStatus(await changeSetting('watch', true))) },
  },
  storage: {
    name: 'Free storage',
    problem: 'Low storage',
    help: 'Less than 2 GB is free, so optimization can fail.',
  },
};

const appName = (id) => status.apps.find((app) => app.id === id)?.name ?? id;

let results;

const check = () => attempt(() => load(['diagnose'], (text) => results?.replaceChildren(resultList(parse(text)))));

const fix = (action) =>
  attempt(async () => {
    await action();
    await check();
  });

export function drawDiagnostics() {
  results = el('div', {}, loading());

  const checkAgain = async () => {
    results.replaceChildren(loading());
    await check();
    snackbar('Check complete');
  };

  drawPage({ title: 'Diagnostics', actions: [iconButton('refresh', 'Check again', checkAgain)] }, results);
  check();
}

function resultList(answer) {
  const all = answer.all('check').map((id) => ({
    id,
    state: answer.get(`state.${id}`),
    detail: answer.get(`detail.${id}`),
    apps: answer.get(`apps.${id}`).split(' ').filter(Boolean).map(appName),
  }));
  const withState = (...states) => all.filter(({ state }) => states.includes(state));
  const section = (title, checks, draw) => (checks.length > 0 ? [subheader(title), group(...checks.map(draw))] : []);

  const issues = withState('error', 'warning');
  const errors = withState('error');
  const count = `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`;

  return el(
    'div',
    {},
    el(
      'div',
      { className: `hero ${errors.length > 0 ? 'broken' : issues.length > 0 ? 'inactive' : ''}` },
      icon(issues.length > 0 ? 'warning' : 'check_circle'),
      el(
        'span',
        { className: 'item-text' },
        el('span', { className: 'hero-title' }, issues.length > 0 ? count : 'No issues'),
        el('span', { className: 'hero-detail' }, `${withState('ok').length} of ${all.length} checks passed`),
      ),
    ),
    ...section('Issues', issues, issueItem),
    ...section('Not checked', withState('skipped'), ({ id, apps }) =>
      item('help', CHECKS[id].name, `Open ${apps.join(', ')}, then check again`),
    ),
    ...section('Passed', withState('ok'), ({ id }) => item('check', CHECKS[id].name)),
  );
}

function issueItem({ id, state, detail, apps }) {
  const { problem, help, fix: solution } = CHECKS[id];
  const text = itemText(problem, help);

  if (apps.length > 0) text.append(el('span', { className: 'item-apps' }, apps.join(', ')));
  if (detail) text.append(el('span', { className: 'item-detail' }, `Conflicts with ${detail}`));
  if (solution) {
    text.append(el('button', { className: 'tonal-button', onclick: solution.action }, solution.label));
  }
  return el('div', { className: `item issue ${state}` }, icon(state === 'error' ? 'error' : 'warning'), text);
}

export function drawStorage() {
  const content = el('div', {}, loading());
  let answer;

  const draw = () => {
    if (!answer) return;

    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const apps = status.apps
      .map((app) => {
        const original = Number(answer.get(`original.${app.id}`));
        const code = compilerOf(app.id).size;
        return { app, original, code, total: app.size + original + code };
      })
      .sort((a, b) => b.total - a.total);

    content.replaceChildren(
      group(
        item(null, 'Total', formatSize(sum(apps.map(({ total }) => total)))),
        item(null, 'Patched APKs', formatSize(sum(apps.map(({ app }) => app.size)))),
        item(null, 'Original APKs', formatSize(sum(apps.map(({ original }) => original)))),
        item(null, 'Compiled code', formatSize(sum(apps.map(({ code }) => code)))),
        item(null, 'Free on the phone', formatSize(Number(answer.get('free')) * 1024)),
      ),
      ...(apps.length > 0 ? [subheader('Apps'), group(...apps.map(storageItem))] : []),
    );
  };

  onStatus(draw);
  drawPage({ title: 'Storage' }, content);

  attempt(async () => {
    await refreshCompiler();
    await load(['storage'], (text) => {
      answer = parse(text);
      draw();
    });
  });
}

const storageItem = ({ app, total }) =>
  el(
    'button',
    { className: 'item', onclick: () => push({ screen: 'app', id: app.id }) },
    appIcon(app),
    itemText(app.name, formatSize(total)),
  );
