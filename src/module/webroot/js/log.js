// Log lines look like "12-29 21:18:40 W/sms: exited with code 139". The native programs also write
// lines without a time, which belong to the line before them.

import { el, group, subheader } from './ui.js';

const LINE = /^(\d\d-\d\d) (\d\d:\d\d:\d\d) ([IWE])\/([a-z-]+): (.*)$/;

function parseLog(text) {
  const entries = [];
  let section = '';

  for (const line of text.split('\n').filter(Boolean)) {
    const match = line.match(LINE);

    if (line.startsWith('===== ')) {
      section = line.slice(6);
    } else if (match) {
      const [, date, time, level, source, message] = match;
      entries.push({ date, time, level, source, message, section });
    } else if (entries.length > 0 && entries.at(-1).section === section) {
      entries.at(-1).message += `\n${line}`;
    } else {
      entries.push({ date: '', time: '', level: 'I', source: section, message: line, section });
    }
  }

  return entries;
}

/** There is no year in the log, so a boot that goes through new year needs December first. */
function sortByTime(entries) {
  const crossesYear = entries.some(({ date }) => date.startsWith('01-'));
  const key = ({ date, time }) => `${crossesYear && date.startsWith('12-') ? '00' : ''}${date} ${time}`;

  return entries.sort((a, b) => (key(a) < key(b) ? -1 : Number(key(a) > key(b))));
}

function dateTitle(date) {
  const [month, day] = date.split('-').map(Number);
  return new Date(2024, month - 1, day).toLocaleDateString('en', { month: 'long', day: 'numeric' });
}

export function logView(text, { showSource = false, problemsOnly = false } = {}) {
  let entries = sortByTime(parseLog(text));
  if (problemsOnly) entries = entries.filter(({ level }) => level !== 'I');

  const view = el('div', { className: 'log' });
  let lastDate = '';
  let lines;

  for (const { date, time, level, source, message } of entries) {
    if (!lines || (showSource && date && date !== lastDate)) {
      lines = group();
      view.append(...(showSource && date ? [subheader(dateTitle(date))] : []), lines);
    }
    lastDate = date;

    lines.append(
      el(
        'div',
        { className: `log-line level-${level.toLowerCase()}` },
        el('span', { className: 'log-message' }, message),
        el(
          'span',
          { className: 'log-origin' },
          el('time', {}, time),
          showSource ? el('span', { className: 'log-source' }, source) : null,
        ),
      ),
    );
  }

  if (entries.length === 0) {
    view.append(el('p', { className: 'empty' }, problemsOnly ? 'No issues' : 'No entries'));
  }

  return view;
}
