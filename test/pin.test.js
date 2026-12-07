import test from 'node:test';
import assert from 'node:assert/strict';
import {devicePinControl, pinAddress} from '../public/pin.js';

test('Qatar pins use a recoverable short code near a city and a full code elsewhere', () => {
  assert.equal(pinAddress([25.28842, 51.53220]), '7GQJ+9V, Doha');
  assert.equal(pinAddress([25.418, 51.508]), 'CG95+66, Lusail');
  assert.equal(pinAddress([24.48, 51.08]), '7HPHF3JJ+22, Qatar');
});

test('device location handles permission, retry and a newer manual pin', () => {
  const button = {isConnected:true}, status = {}, pins = [];
  let success, fail;
  const geo = {getCurrentPosition(ok, error) {success=ok; fail=error;}};
  const device = devicePinControl(geo, button, status, point=>pins.push(point));
  const here = {coords:{latitude:25.28842,longitude:51.53220}};
  device.request();
  assert.equal(button.disabled, true);
  fail({code:1});
  assert.match(status.textContent, /access is off/);
  assert.equal(button.disabled, false);
  button.onclick();
  device.cancel();
  success(here);
  assert.equal(pins.length, 0);
  button.onclick();
  success({coords:{latitude:40,longitude:-111}});
  assert.match(status.textContent, /outside/);
  assert.equal(pins.length, 0);
  button.onclick();
  success(here);
  assert.deepEqual(pins, [[25.28842,51.53220]]);
  button.onclick();
  button.isConnected=false;
  success(here);
  assert.equal(pins.length, 1);
});
