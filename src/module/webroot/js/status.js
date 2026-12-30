// The last status of the module, and the parts of the screen that follow it.

import { load, parse, readStatus } from './module.js';
import { snackbar } from './ui.js';

export let status;
let listeners = [];

/** Runs now and again whenever the status changes, until another screen opens. */
export function onStatus(listener) {
  listeners.push(listener);
  listener();
}

export function forgetListeners() {
  listeners = [];
}

export function notify() {
  listeners.forEach((listener) => listener());
}

export function setStatus(value) {
  status = value;
  notify();
  document.getElementById('reboot').hidden = !status.updated;
}

// What Android tells about the compiled code of each app. Empty until the first answer.
let compiler = parse('');
let compilerTimer;

export const compilerOf = (id) => ({
  known: compiler.get(`filter.${id}`) !== '',
  filter: compiler.get(`filter.${id}`),
  compiled: compiler.get(`compiled.${id}`) === '1',
  reason: compiler.get(`reason.${id}`),
  size: Number(compiler.get(`code.${id}`)),
  busy: compiler.get(`compiling.${id}`) === '1',
});

/** Reads again every few seconds while Android compiles an app. */
export async function refreshCompiler() {
  clearTimeout(compilerTimer);

  await load(['compiler'], (text) => {
    compiler = parse(text);
    notify();
  });
  if (status.apps.some(({ id }) => compilerOf(id).busy)) {
    compilerTimer = setTimeout(() => attempt(refreshCompiler), 3000);
  }
}

export const refreshStatus = async () => setStatus(await readStatus());

/** Runs an action and shows its error, if any. */
export async function attempt(action) {
  try {
    await action();
  } catch (error) {
    snackbar(error.message);
  }
}
