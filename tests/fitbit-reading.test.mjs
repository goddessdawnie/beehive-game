import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFitbitReading } from '../supabase/functions/fitbit-battery/reading.mjs';

const first = { name: 'users/me/pairedDevices/first', deviceType: 'TRACKER',
  lastSyncTime: '2026-12-19T16:00:00Z', batteryLevel: 9 };
const second = { ...first, name: 'users/me/pairedDevices/second' };
test('paired device reading rejects ambiguity, omitted battery, and unknown sync time', () => {
  const read = (...pairedDevices) => selectFitbitReading({ pairedDevices });
  assert.deepEqual(read(first, { ...second, deviceType: 'SCALE' }), {
    level: 9, syncedAt: first.lastSyncTime,
  });
  assert.equal(read(first, second), null);
  assert.equal(selectFitbitReading({ pairedDevices:[first], nextPageToken:'more' }), null);
  assert.deepEqual(selectFitbitReading({ pairedDevices:[first, second] }, second.name),
    { level: 9, syncedAt: second.lastSyncTime });
  for (const level of [undefined, null, '9', -1, 101, 9.5]) {
    assert.equal(read({ ...first, batteryLevel: level }), null);
  }
  assert.equal(read({ ...first, lastSyncTime: '' }), null);
  assert.equal(read({ ...first, batteryLevel: 0 }).level, 0);
});
