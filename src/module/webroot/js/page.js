// The parts that all screens have.

import { goBack } from './router.js';
import { el, iconButton, snackbar } from './ui.js';

const appBar = document.getElementById('app-bar');

export function drawPage({ title, actions = [] }, ...content) {
  const isTab = document.body.classList.contains('with-nav');
  const headline = el('h1', {}, title);

  appBar.replaceChildren(
    ...(isTab ? [] : [iconButton('arrow_back', 'Back', goBack)]),
    el('span', { className: 'app-bar-title', 'aria-hidden': true }, title),
    ...actions,
  );
  document
    .getElementById('page')
    .replaceChildren(el('div', {}, el('div', { className: 'headline' }, headline), ...content));

  headlineObserver.disconnect();
  headlineObserver.observe(headline);
}

const headlineObserver = new IntersectionObserver(
  ([entry]) => appBar.classList.toggle('scrolled', !entry.isIntersecting),
  { rootMargin: '-80px 0px 0px' },
);

export const loading = () => el('div', { className: 'loading', role: 'progressbar', 'aria-label': 'Loading' });

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    snackbar('Copied');
  } catch {
    snackbar('Could not copy');
  }
}
