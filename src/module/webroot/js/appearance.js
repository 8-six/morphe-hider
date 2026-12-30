// Theme, colors and order of the app list. The default is Material You: the wallpaper colors that Android made.

import { run } from './module.js';
import { PALETTES, ROLES } from './palettes.js';

const STORAGE_KEY = 'morphe_hider.appearance';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;

export const appearance = {
  theme: 'system',
  color: 'wallpaper',
  black: false,
  wallpaper: null,
  sort: 'name',
  packages: false,
  ...load(),
};

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Without storage, the choice lasts until the page closes.
  }
}

const isDark = () => (appearance.theme === 'system' ? systemDark.matches : appearance.theme === 'dark');

/** Returns null when only the manager's colors.css can give the wallpaper colors. */
function paletteFor(color) {
  if (color !== 'wallpaper') return PALETTES[color];
  if (appearance.wallpaper) return appearance.wallpaper;

  // colors.css only has the colors of the current system theme.
  const managerHasColors = getComputedStyle(root).getPropertyValue('--primary') !== '';
  return managerHasColors && isDark() === systemDark.matches ? null : PALETTES.green;
}

export function colorOf(color, role) {
  const palette = paletteFor(color);
  return palette ? palette[isDark() ? 'dark' : 'light'][ROLES.indexOf(role)] : `var(--${role})`;
}

export function applyAppearance() {
  ROLES.forEach((role) => root.style.removeProperty(`--${role}`));

  const palette = paletteFor(appearance.color);
  const mode = isDark() ? 'dark' : 'light';

  if (palette) ROLES.forEach((role, index) => root.style.setProperty(`--${role}`, palette[mode][index]));
  if (isDark() && appearance.black) {
    root.style.setProperty('--surface', '#000000');
    root.style.setProperty('--surfaceContainer', '#000000');
  }
  root.dataset.theme = mode;
}

export function changeAppearance(values) {
  Object.assign(appearance, values);
  save();
  applyAppearance();
}

/** Reads the colors from Android. The last ones are kept, so the next start does not flash. */
export async function readWallpaperColors() {
  const colors = Object.fromEntries((await run('colors')).split('\n').map((line) => line.split('=')));
  const list = (mode) => ROLES.map((role) => colors[`${role}.${mode}`]);
  const wallpaper = { light: list('light'), dark: list('dark') };

  if ([...wallpaper.light, ...wallpaper.dark].every(Boolean)) changeAppearance({ wallpaper });
}

systemDark.addEventListener('change', applyAppearance);
applyAppearance();
