// The last status of the module, and the parts of the screen that follow it.

import { readStatus } from './module.js';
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

export const refreshStatus = async () => setStatus(await readStatus());

/** Runs an action and shows its error, if any. */
export async function attempt(action) {
  try {
    await action();
  } catch (error) {
    snackbar(error.message);
  }
}
