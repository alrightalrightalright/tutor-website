export const HOUR = 3600000;
const dohaDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Qatar', dateStyle: 'medium', timeStyle: 'short'
});
const currencyAmount = new Intl.NumberFormat('en-GB', {maximumFractionDigits: 2});

export function hourLabel(duration = 1) {
  return duration + (duration === 1 ? ' hour' : ' hours');
}

export function lessonRange(start, duration = 1) {
  return dohaDateTime.formatRange(start, start + duration * HOUR);
}

export function lessonTotal(rate, duration = 1) {
  return rate === null ? 'By quote' : currencyAmount.format(rate * duration) + ' QAR';
}
