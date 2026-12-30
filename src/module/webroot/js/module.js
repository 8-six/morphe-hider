// Runs cli.sh as root through the "ksu" object that the manager adds to the page.

import { quiet, settled } from './router.js';

const CLI = '/data/adb/modules/morphe_hider/cli.sh';

let calls = 0;

export const isAvailable = () => typeof window.ksu?.spawn === 'function';

/**
 * Every argument is a fixed name from this app or the name of a package, never free text.
 *
 * ksu.exec would freeze the page until the command ends. ksu.spawn only freezes it while the
 * manager opens a root shell, so wait for the animations first.
 */
export async function run(...args) {
  if (args.some((arg) => !/^[A-Za-z0-9._-]+$/.test(arg))) {
    throw new Error(`Invalid argument: ${args.join(' ')}`);
  }

  await settled();

  return new Promise((resolve, reject) => {
    const callback = `morphe_hider_callback_${calls++}`;

    const stdout = [];
    const stderr = [];

    // The manager calls these three objects, one line at a time.
    window[callback] = {
      stdout: { emit: (event, line) => stdout.push(line) },
      stderr: { emit: (event, line) => stderr.push(line) },

      emit(event, code) {
        if (event !== 'exit') return;
        delete window[callback];

        if (code === 0) {
          resolve(stdout.join('\n').trimEnd());
        } else {
          reject(new Error(stderr.join('\n').trim() || `Exit code ${code}`));
        }
      },
    };

    window.ksu.spawn(`sh ${CLI}`, JSON.stringify(args), '{}', callback);
  });
}

/** Reads key=value lines. A key can repeat, so every value is a list. */
export function parse(text) {
  const values = {};

  for (const line of text.split('\n')) {
    const separator = line.indexOf('=');
    if (separator < 0) continue;

    const key = line.slice(0, separator);
    (values[key] ??= []).push(line.slice(separator + 1));
  }

  return {
    get: (key) => values[key]?.[0] ?? '',
    all: (key) => values[key] ?? [],
  };
}

function parseStatus(text) {
  const values = parse(text);

  return {
    version: values.get('version'),
    updated: values.get('updated') === '1',
    hide: values.get('config.hide') === '1',
    watch: values.get('config.watch') === '1',
    optimize: values.get('config.optimize') === '1',
    watcher: values.get('watcher'),

    apps: values.all('app').map((id) => ({
      id,
      ...parseApk(values.get(`apk.${id}`)),
      name: values.get(`name.${id}`) || id,
      version: values.get(`version.${id}`),
      hide: values.get(`hide.${id}`) === '1',
      hidden: values.get(`hidden.${id}`) === '1',
      blocked: values.get(`blocked.${id}`) === '1',
      patch: values.get(`patch.${id}`),
      problem: values.get(`problem.${id}`),
    })),
  };
}

/** The time is in milliseconds. Both are 0 if the patched APK is missing. */
function parseApk(text) {
  const [seconds, size] = text.split(' ').map(Number);
  return { patchedAt: (seconds || 0) * 1000, size: size || 0 };
}

export const readStatus = async () => parseStatus(await run('status'));

/** Returns the new status. */
export const changeSetting = async (key, value) => parseStatus(await run('set', key, value ? '1' : '0'));

/** Returns the new status. */
export const changeApp = async (id, hide) => parseStatus(await run('set-app', id, hide ? '1' : '0'));

/** Patches the app again, or uses the original one until the next boot. Returns the new status. */
export const changePatch = async (id, patched) => parseStatus(await run('use', patched ? 'patch' : 'unpatch', id));

/** Returns the version of the update, or '' without an update. */
export const checkUpdate = async () => parse(await run('check-update')).get('update');

/** Returns the new status. */
export const installUpdate = async () => parseStatus(await run('update'));

const answers = new Map();

/** Shows the last answer at once, and then the new one if it is different. */
export async function load(args, show) {
  const key = args.join(' ');
  const last = answers.get(key);
  if (last !== undefined) {
    show(last);
    if (!(await quiet())) return;
  }

  const answer = await run(...args);
  answers.set(key, answer);
  if (answer !== last) show(answer);
}

/** Reads what the other screens show, so they open without waiting. */
export async function preload() {
  await quiet();
  await load(['log'], () => {});

  await quiet();
  await load(['device'], () => {});
}

export const forgetLogs = () => answers.clear();
