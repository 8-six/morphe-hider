import { icon } from './icons.js';

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);

  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) {
      node.addEventListener(name.slice(2), value);
    } else if (name in node && name !== 'role') {
      node[name] = value;
    } else {
      node.setAttribute(name, value);
    }
  }

  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

export function iconButton(name, label, onclick) {
  return el('button', { className: 'icon-button', title: label, 'aria-label': label, onclick }, icon(name));
}

export function subheader(text) {
  return el('h2', { className: 'subheader' }, text);
}

/** Items in one card. */
export function group(...items) {
  return el('div', { className: 'group' }, ...items);
}

export function itemText(title, detail) {
  return el(
    'span',
    { className: 'item-text' },
    el('span', { className: 'item-title' }, title),
    detail ? el('span', { className: 'item-detail' }, detail) : null,
  );
}

export function item(name, title, detail) {
  return el('div', { className: 'item' }, name ? icon(name) : null, itemText(title, detail));
}

export function actionItem(name, title, detail, onclick) {
  return el('button', { className: 'item', onclick }, icon(name), itemText(title, detail));
}

export function warning(text) {
  return el('div', { className: 'item problem' }, icon('warning'), itemText(text));
}

export function chip(label, selected, onclick) {
  return el(
    'button',
    { className: 'chip', 'aria-pressed': selected, onclick },
    el('span', { className: 'chip-check' }, icon('check')),
    label,
  );
}

export function segments(label, options, selected, onselect) {
  const buttons = options.map(([value, name]) =>
    el(
      'button',
      { className: 'segment', role: 'radio', 'aria-checked': value === selected, onclick: () => onselect(value) },
      name,
    ),
  );

  return el('div', { className: 'segments', role: 'radiogroup', 'aria-label': label }, ...buttons);
}

/** Moves at once, and goes back if onchange fails. */
export function switchButton(className, checked, onchange, ...content) {
  const thumb = el('span', { className: 'thumb' }, icon('close'), icon('check'));
  const node = el(
    'button',
    { className, role: 'switch', 'aria-checked': checked },
    ...content,
    el('span', { className: 'switch' }, thumb),
  );

  node.addEventListener('click', async () => {
    const value = node.getAttribute('aria-checked') !== 'true';
    node.setAttribute('aria-checked', value);
    node.disabled = true;

    try {
      await onchange(value);
    } catch (error) {
      node.setAttribute('aria-checked', !value);
      snackbar(error.message);
    } finally {
      node.disabled = false;
    }
  });

  return node;
}

let snackbarTimer;

export function snackbar(text) {
  const bar = document.getElementById('snackbar');

  clearTimeout(snackbarTimer);
  bar.textContent = text;
  bar.hidden = false;
  snackbarTimer = setTimeout(hideSnackbar, 4000);
}

export function hideSnackbar() {
  document.getElementById('snackbar').hidden = true;
}

const RIPPLE_TARGETS =
  '.item, .item-main, .tonal-button, .quick, button.hero, .chip, .fab, .icon-button, .text-button, .segment';

document.addEventListener('pointerdown', (event) => {
  const target = event.target.closest(RIPPLE_TARGETS);
  if (!target?.matches('button:enabled')) return;

  const box = target.getBoundingClientRect();
  const size = Math.hypot(box.width, box.height) * 2;
  const ripple = el('span', { className: 'ripple' });

  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${event.clientX - box.left - size / 2}px`;
  ripple.style.top = `${event.clientY - box.top - size / 2}px`;
  ripple.addEventListener('animationend', () => ripple.remove());
  target.append(ripple);
});
