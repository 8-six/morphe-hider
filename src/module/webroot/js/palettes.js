// Tonal spot palettes made with @material/material-color-utilities. Each list follows ROLES.

export const ROLES = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'secondaryContainer',
  'onSecondaryContainer',
  'error',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'onSurface',
  'onSurfaceVariant',
  'outline',
  'outlineVariant',
  'inverseSurface',
  'inverseOnSurface',
];

const palette = (name, light, dark) => ({ name, light: light.split(' '), dark: dark.split(' ') });

export const PALETTES = {
  green: palette(
    'Green',
    '#426833 #ffffff #c3efad #2b4f1e #d8e7cb #3d4b36 #ba1a1a #ffdad6 #93000a #f8faf0 ' +
      '#ecefe5 #e7e9df #e1e4da #191d17 #43483f #73796e #c3c8bb #2e312b #eff2e8',
    '#a8d293 #153809 #2b4f1e #c3efad #3d4b36 #d8e7cb #ffb4ab #93000a #ffdad6 #11140f ' +
      '#1d211a #272b25 #32362f #e1e4da #c3c8bb #8d9387 #43483f #e1e4da #2e312b',
  ),
  blue: palette(
    'Blue',
    '#475d92 #ffffff #d9e2ff #2e4578 #dce2f9 #404659 #ba1a1a #ffdad6 #93000a #faf8ff ' +
      '#eeedf4 #e8e7ef #e2e2e9 #1a1b20 #44464f #757780 #c5c6d0 #2f3036 #f1f0f7',
    '#b0c6ff #152e60 #2e4578 #d9e2ff #404659 #dce2f9 #ffb4ab #93000a #ffdad6 #121318 ' +
      '#1e1f25 #282a2f #33343a #e2e2e9 #c5c6d0 #8f9099 #44464f #e2e2e9 #2f3036',
  ),
  purple: palette(
    'Purple',
    '#6c538b #ffffff #eedbff #543b72 #ecddf7 #4c4357 #ba1a1a #ffdad6 #93000a #fff7ff ' +
      '#f3ebf4 #ede6ee #e8e0e8 #1d1a20 #4a454e #7b757f #ccc4cf #332f35 #f6eef6',
    '#d8bafa #3c245a #543b72 #eedbff #4c4357 #ecddf7 #ffb4ab #93000a #ffdad6 #151218 ' +
      '#211e24 #2c292f #373339 #e8e0e8 #ccc4cf #958e99 #4a454e #e8e0e8 #332f35',
  ),
  orange: palette(
    'Orange',
    '#8e4d2e #ffffff #ffdbcd #71361a #ffdbcd #5d4034 #ba1a1a #ffdad6 #93000a #fff8f6 ' +
      '#fceae4 #f6e5de #f1dfd8 #231a16 #52443d #85736c #d8c2ba #382e2a #ffede7',
    '#ffb595 #542105 #71361a #ffdbcd #5d4034 #ffdbcd #ffb4ab #93000a #ffdad6 #1a110e ' +
      '#271e1a #322824 #3d322e #f1dfd8 #d8c2ba #a08d85 #52443d #f1dfd8 #382e2a',
  ),
};
