// Screens, dialogs and the transitions between them. Pushed screens and dialogs add a history entry,
// so the back gesture closes them instead of leaving the page.

import { el, hideSnackbar } from './ui.js';
import { icon } from './icons.js';

const dialog = document.getElementById('dialog');
const scrollPositions = new Map();

let drawRoute;
let current;
let transition;
let lastTouch = -Infinity;

const QUIET_MS = 700;

history.scrollRestoration = 'manual';

export function start(draw, route) {
  drawRoute = draw;
  history.replaceState(route, '');
  show(route);
}

function show(route, motion) {
  if (current) scrollPositions.set(current.screen, window.scrollY);
  hideSnackbar();

  // "tab", "forward", "back" or nothing. The names are used in style.css.
  document.documentElement.dataset.motion = motion ?? '';
  current = route;
  drawRoute(route);
  window.scrollTo(0, motion === 'back' ? (scrollPositions.get(route.screen) ?? 0) : 0);
}

/** Fades to the result of update. Taps are lost until it ends, so do not use it between screens. */
export function fade(update) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !document.startViewTransition) {
    update();
    return;
  }

  document.documentElement.dataset.motion = '';
  transition = document.startViewTransition(update);
}

/** Waits for the running transition, and for the browser to paint the last change. */
export async function settled() {
  await transition?.finished.catch(() => {});
  if (document.hidden) return;
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
}

/** Waits for a pause in the taps. Returns false if another screen opened meanwhile. */
export async function quiet() {
  const route = current;

  for (;;) {
    const wait = lastTouch + QUIET_MS - performance.now();
    if (wait <= 0) return current === route;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

document.addEventListener('pointerdown', () => (lastTouch = performance.now()), { capture: true });

export function openTab(screen) {
  if (current.screen === screen) return;

  history.replaceState({ screen }, '');
  show({ screen }, 'tab');
}

export function push(route) {
  history.pushState(route, '');
  show(route, 'forward');
}

export function goBack() {
  history.back();
}

window.addEventListener('popstate', (event) => {
  if (dialog.open) {
    dialog.close();
  } else {
    show(event.state, 'back');
  }
});

dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  goBack();
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) goBack();
});

export function confirm({ name, title, text, action, onconfirm }) {
  const accept = () => {
    goBack();
    onconfirm();
  };

  dialog.replaceChildren(
    el(
      'div',
      { className: 'dialog-content' },
      icon(name),
      el('h2', { id: 'dialog-title' }, title),
      el('p', {}, text),
      el(
        'div',
        { className: 'dialog-actions' },
        el('button', { className: 'text-button', onclick: goBack }, 'Cancel'),
        el('button', { className: 'text-button', onclick: accept }, action),
      ),
    ),
  );

  hideSnackbar();
  history.pushState(current, '');
  dialog.showModal();
}
