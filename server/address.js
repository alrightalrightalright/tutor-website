import {need, validPin} from './config.js';

const locator = 'https://services.gisqatar.org.qa/server/rest/services/Vector/QARS_WGS84_LOCATOR/GeocodeServer/reverseGeocode';

export async function addressForPin(pin) {
  need(validPin(pin), 'Choose a location in Qatar.');
  const [lat, lon] = pin;
  const url = new URL(locator);
  url.search = new URLSearchParams({location:lon.toFixed(5)+','+lat.toFixed(5), outSR:'4326', distance:'120', f:'json'});
  const response = await fetch(url, {signal:AbortSignal.timeout(7500)});
  if (!response.ok) throw new Error('Address lookup unavailable.');
  const result = await response.json();
  if (result.error && result.error.code !== 400) throw new Error('Address lookup unavailable.');
  const code = /^(\d{2})(\d{4})(\d{4})$/.exec(result.address?.Match_addr || '');
  const location = result.location;
  if (!code || !Number.isFinite(location?.x) || !Number.isFinite(location.y)) return {address:''};
  const distance = Math.hypot((location.y-lat)*111320, (location.x-lon)*111320*Math.cos(lat*Math.PI/180));
  if (distance > 120) return {address:''};
  const parts = [];
  if (distance <= 40 && Number(code[3])) parts.push('Building '+Number(code[3]));
  if (Number(code[2])) parts.push('Street '+Number(code[2]));
  if (Number(code[1])) parts.push('Zone '+Number(code[1]));
  return {address:parts.length ? parts.concat('Qatar').join(', ') : ''};
}
