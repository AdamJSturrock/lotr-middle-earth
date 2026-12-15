import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAVERN_PITS } from '../../../public/crossing/isengardCaverns.mjs';
import { floodReachAt, gatePhase, outletX, outletZ, steamPhaseAt } from '../../../public/crossing/musterFlood.mjs';

test('the bore passes the arch before any steam and reaches every pit before full flood', () => {
  assert.ok(floodReachAt(0) < 0);
  assert.equal(floodReachAt(gatePhase), -15);
  for (const { x, z } of CAVERN_PITS) {
    const arrival = steamPhaseAt(x, z);
    const distance = Math.hypot(x - outletX, z - outletZ);
    assert.ok(arrival > gatePhase && arrival < 1);
    assert.ok(Math.abs(floodReachAt(arrival) - distance) < 1e-6);
    assert.ok(floodReachAt(1) >= distance + 81);
  }
});
