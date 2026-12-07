import {hourLabel, lessonRange, lessonTotal} from './duration.js';

import {pinAddress} from './pin.js';

export function whatsappNumber(value) {
  if (typeof value !== 'string') return '';
  let number = value.trim().replace(/[\s()-]/g, '');
  if (/^\d{8}$/.test(number)) number = '+974' + number;
  if (number.startsWith('00')) number = '+' + number.slice(2);
  return /^\+?[1-9]\d{7,14}$/.test(number) ? number.replace(/^\+/, '') : '';
}

function lessonDetails(slot, data) {
  const price = data.rate === null ? 'Quote requested'
    : lessonTotal(data.rate, data.duration) + ' total (' + data.rate + ' QAR/hour)';
  return [
    data.grade + ' · ' + data.subject,
    lessonRange(slot, data.duration) + ' Doha time (' + hourLabel(data.duration) + ')',
    data.format + ' · ' + price
  ];
}

export function requestText(id, slot, data) {
  const lines = [
    'Hi! I’d like to request this lesson.',
    ...lessonDetails(slot, data),
    'Name: ' + data.name,
    'Phone: ' + data.phone
  ];
  if (data.newStudent) lines.push('New student');
  if (data.pin) {
    lines.push('Pin: ' + pinAddress(data.pin));
    if (data.address) lines.push('Address: ' + data.address);
    lines.push('Map pin: https://maps.google.com/?q=' + data.pin.join(','));
  }
  if (data.notes) lines.push('Notes: ' + data.notes);
  lines.push('Request ' + id.slice(0, 8).toUpperCase());
  return lines.join('\n');
}

export function decisionText(row) {
  const data = row.data;
  const result = row.status === 'confirmed' ? 'Your lesson is confirmed.' : 'I’m unable to confirm this lesson.';
  return ['Hi ' + data.name + '! ' + result, ...lessonDetails(row.slot, data),
    'Request ' + row.id.slice(0, 8).toUpperCase()].join('\n');
}

export function whatsappLink(number, text) {
  const digits = whatsappNumber(number);
  if (!digits) throw new Error('A valid WhatsApp number is required.');
  const link = new URL('https://wa.me/' + digits);
  link.searchParams.set('text', text);
  return link.href;
}
