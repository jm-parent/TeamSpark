import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZONE_MIN_SIZE, defaultZones, moveZone, resizeZone } from './zones.ts';

const zone = { x: 10, y: 20, w: 30, h: 10 };

test('déplacer une zone la garde dans le cadre', () => {
  assert.deepEqual(moveZone(zone, 5, 5), { x: 15, y: 25, w: 30, h: 10 });
  assert.deepEqual(moveZone(zone, -50, -50), { x: 0, y: 0, w: 30, h: 10 });
  assert.deepEqual(moveZone(zone, 500, 500), { x: 70, y: 90, w: 30, h: 10 });
});

test('redimensionner une zone respecte le cadre et la taille minimale', () => {
  assert.deepEqual(resizeZone(zone, 10, 5), { x: 10, y: 20, w: 40, h: 15 });
  assert.deepEqual(resizeZone(zone, 500, 500), { x: 10, y: 20, w: 90, h: 80 });
  assert.deepEqual(resizeZone(zone, -100, -100), { x: 10, y: 20, w: ZONE_MIN_SIZE, h: ZONE_MIN_SIZE });
});

test('les emplacements par défaut restent dans le cadre et ne se chevauchent pas', () => {
  for (const count of [2, 3, 4]) {
    const zones = defaultZones(count);
    assert.equal(zones.length, count);
    for (const z of zones) {
      assert.ok(z.x >= 0 && z.x + z.w <= 100 && z.y >= 0 && z.y + z.h <= 100, JSON.stringify(z));
    }
    for (let i = 1; i < count; i++) assert.ok(zones[i].y >= zones[i - 1].y + zones[i - 1].h, 'chevauchement');
  }
});
