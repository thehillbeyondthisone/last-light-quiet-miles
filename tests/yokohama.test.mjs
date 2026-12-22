import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {project} from '../tools/yokohama/geo.mjs';
import {advanceDrive} from '../src/z31/driveStep.js';
import {action, createState} from '../src/z31/state.js';
import {ribbonGeometry} from '../src/z31/yokohama/geometry.js';
import {createYokohamaDriveMap, createYokohamaGuide, createYokohamaLayout, sampleYokohamaRoute} from '../src/z31/yokohama/route.js';

const geographicData = JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json', import.meta.url), 'utf8'));
const layout = createYokohamaLayout(geographicData);

test('each waterfront route edge matches two consecutive nodes on its cited, directed OSM way', async () => {
  const {route, source, buildings, coastline} = geographicData;
  const raw = gunzipSync(await readFile(new URL('../tools/yokohama/source.osm.json.gz', import.meta.url)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), source.sourceSha256);
  const ways = new Map(JSON.parse(raw).elements.filter(element => element.type === 'way').map(way => [way.id, way]));
  assert.match(source.attribution, /OpenStreetMap/i);
  assert.ok(buildings.length && coastline.length);
  assert.equal(route.nodeIds.length, route.points.length);
  assert.equal(route.nodeIds[0], route.nodeIds.at(-1));
  assert.ok(route.nodeIds.every(id => Number.isSafeInteger(id) && id > 0));
  let nextStart = 0;
  for (const segment of route.segments) {
    assert.ok(Number.isSafeInteger(segment.wayId) && segment.wayId > 0);
    assert.equal(segment.startIndex, nextStart, 'consecutive OSM ways share a real junction');
    assert.ok(segment.endIndex > segment.startIndex);
    const way = ways.get(segment.wayId);
    assert.equal(way?.tags.highway, segment.highway);
    if (['yes', '1', 'true'].includes(way.tags.oneway)) assert.equal(segment.direction, 1);
    if (way.tags.oneway === '-1') assert.equal(segment.direction, -1);
    let cursor = way.nodes.indexOf(route.nodeIds[segment.startIndex]);
    assert.ok(cursor >= 0);
    for (let i = segment.startIndex; i <= segment.endIndex; i++, cursor += segment.direction) {
      assert.equal(way.nodes[cursor], route.nodeIds[i], `OSM way ${way.id}, route node ${i}`);
      const [x, z] = project(way.geometry[cursor]);
      const [mappedX, mappedZ] = route.points[i];
      assert.ok(Math.hypot(x - mappedX, z - mappedZ) < .075, 'OSM position matches the decimetre-rounded route');
    }
    nextStart = segment.endIndex;
  }
  assert.equal(nextStart, route.points.length - 1);
});

test('the waterfront circuit keeps the surveyed length, a closed seam and a drivable spawn', () => {
  assert.ok(layout.closed);
  const surveyed = geographicData.route.points;
  assert.ok(surveyed.length > 2);
  const surveyedLength = surveyed.reduce((sum, [x, z], index) => {
    const [nextX, nextZ] = surveyed[(index + 1) % surveyed.length];
    return sum + Math.hypot(nextX - x, nextZ - z);
  }, 0);
  assert.ok(surveyedLength >= 3000 && surveyedLength <= 5000, `surveyed ${surveyedLength} m`);
  assert.ok(layout.length >= 3000 && layout.length <= 5000, `drivable ${layout.length} m`);
  assert.ok(Math.abs(layout.length - surveyedLength) / surveyedLength < .025, 'junction smoothing preserves the scale');
  for (const p of layout.samples) {
    assert.ok([p.x, p.z, p.y, p.heading, p.pitch, p.width, p.distance].every(Number.isFinite));
    assert.ok(p.width > 0);
  }
  const first = layout.samples[0], last = layout.samples.at(-1);
  assert.deepEqual([first.x, first.y, first.z], [last.x, last.y, last.z]);
  const wrapped = sampleYokohamaRoute(layout, layout.length);
  assert.ok(Math.hypot(first.x - wrapped.x, first.z - wrapped.z) < .001);
  const map = createYokohamaDriveMap(layout);
  assert.ok(map.footprintFree(layout.spawn.x, layout.spawn.z, layout.spawn.heading));
  assert.equal(map.footprintFree(100000, 100000, 0), false);
});

test('the lane fits inside a wet-road mesh with metre-scale coordinates and upward normals', () => {
  const road = layout.segments.find(segment => segment.id === 'waterfront');
  const geometry = ribbonGeometry([road], {surface:true});
  try {
    const {position, normal, surfaceUV, surfaceProfile} = geometry.attributes;
    assert.equal(position.count, road.samples.length * 2);
    assert.equal(surfaceUV.count, position.count);
    assert.equal(surfaceProfile.count, position.count);
    assert.equal(geometry.index.count, (road.samples.length - 1) * 6);
    assert.ok(position.array.every(Number.isFinite));
    for (let i = 0; i < position.count; i += 2) {
      assert.ok(normal.getY(i) > .7, 'road surface faces the seated camera');
      assert.ok(surfaceUV.getX(i) < 0 && surfaceUV.getX(i + 1) > 0, 'rain detail spans both edges');
      assert.ok(surfaceProfile.getX(i) > 0);
    }
    const {x, z, heading} = layout.spawn;
    const center = layout.centerlineSamples[0];
    const lateral = (x - center.x) * Math.cos(center.heading) - (z - center.z) * Math.sin(center.heading);
    assert.ok(lateral < -.5 && lateral > -center.width / 2, 'the car starts on the left side');
    assert.ok(Math.cos(heading - center.heading) > .9, 'the car faces the direction of travel');
  } finally {
    geometry.dispose();
  }
});

for (const [targetSpeed, dt] of [[35, 1 / 60], [55, .05]]) {
  test(`the stock car completes a guided lap at ${targetSpeed} km/h set speed and ${Math.round(1 / dt)} Hz`, t => {
    const map = createYokohamaDriveMap(layout);
    const guide = createYokohamaGuide(layout, map);
    const state = Object.assign(createState(), layout.spawn, {targetSpeed});
    action(state, 'ignition');
    action(state, 'cruise');
    let seconds = 0, maxSpeed = 0;
    while (seconds < 900 && guide.diagnostics().laps === 0) {
      const {x, z} = state;
      advanceDrive(state, dt, {}, map, guide);
      const moved = Math.hypot(state.x - x, state.z - z);
      assert.ok(moved <= state.targetSpeed / 3.6 * dt + .001, 'the car remains on the physics clock');
      assert.equal(state.contacts || 0, 0, `contact at ${state.travel.toFixed(1)} m (${state.x}, ${state.z})`);
      maxSpeed = Math.max(maxSpeed, state.speed);
      seconds += dt;
    }
    assert.equal(guide.diagnostics().laps, 1, `stopped after ${state.travel.toFixed(1)} m, ${JSON.stringify(guide.diagnostics())}`);
    assert.equal(guide.diagnostics().cuts, 0);
    assert.ok(state.travel > .98 * layout.length && state.travel < 1.02 * layout.length);
    assert.ok(Math.hypot(state.x - layout.spawn.x, state.z - layout.spawn.z) < 12);
    assert.ok(maxSpeed > 30);
    t.diagnostic(JSON.stringify({seconds:Math.round(seconds), travelMeters:Math.round(state.travel), maxKmh:Math.round(maxSpeed)}));
  });
}
