// Osgiliath's bridge, in metres from the centre of the channel. X follows
// the roadway, Z the current. Keep the existing three city material batches.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { bridge } from './anduin.mjs';

function masonry() {
  const positions = [], indices = [];
  // Separate vertices on each face keep the arrises sharp.
  function face(points) {
    const start = positions.length / 3;
    for (const p of points) positions.push(...p);
    for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i);
  }

  // Join two convex sections. The first section winds outwards.
  function solid(front, back) {
    face(front);
    for (let i = 0; i < front.length; i++) {
      const j = (i + 1) % front.length;
      face([front[i], back[i], back[j], front[j]]);
    }
    face(back.reverse());
  }

  function slab(profile, z, depth) {
    const section = v => profile.map(([x, y]) => [x, y, v]);
    solid(section(z + depth / 2), section(z - depth / 2));
  }

  function block(x, y, z, width, height, depth, chip = 0) {
    const a = x - width / 2, b = x + width / 2, top = y + height;
    slab(chip
      ? [[a, y], [b, y], [b, top - chip], [b - chip, top], [a + chip / 2, top], [a, top - chip / 2]]
      : [[a, y], [b, y], [b, top], [a, top]], z, depth);
  }

  function geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  return { slab, solid, block, geometry };
}

export function buildOsgiliathBridge() {
  const stone = masonry(), dark = masonry(), worn = masonry();
  const bay = bridge.span / (bridge.piers - 1);
  const halfPier = bridge.pierWidth / 2;
  const nose = bridge.cutwaterOffset + halfPier;
  const spring = 2, deck = 20;
  const radius = bay / 2 - halfPier;
  const sectors = 19;
  const breach = Math.floor((bridge.piers - 1) / 2) - 1;

  function pier(x) {
    // Octagonal courses. The foot follows the contact foam at water level,
    // then steps back into a sloping cutwater and a narrower buttress.
    function ring(y, w, d, c) {
      return [[-w+c,-d],[w-c,-d],[w,-d+c],[w,d-c],[w-c,d],[-w+c,d],[-w,d-c],[-w,-d+c]]
        .map(([u, v]) => [x + u, y, v]);
    }
    dark.solid(ring(-23, halfPier, nose, 1.8), ring(-1, halfPier, nose, 1.8));
    worn.solid(ring(-1, 7.9, nose + 0.3, 2), ring(0, 7.9, nose + 0.3, 2));
    stone.solid(ring(0, 7.7, nose, 2), ring(5, 6.6, 15.5, 3.6));
    stone.solid(ring(5, 6.6, 15.5, 3.6), ring(18, 5.3, 14, 3.6));
    dark.solid(ring(17.8, 5.4, 14.1, 3.6), ring(19.5, 6.5, 15, 3.6));
    stone.solid(ring(19.5, 6.6, 15.2, 3.6), ring(21.2, 6.6, 15.2, 3.6));
    stone.block(x, spring, 0, bridge.pierWidth, deck - spring, 21);
    for (const side of [-1, 1]) {
      // A narrow projecting pilaster and its paired corbels below the lookout.
      stone.block(x, 4, side * 15, 2, 12.3, 1.6);
      worn.block(x, 16.3, side * 14.8, 3.2, 1.5, 2.4, .35);
      for (const s of [-1, 1]) {
        stone.block(x + s * 3.6, 16.2, side * 13, 1.3, 2.8, 2.2, .35);
      }
      stone.block(x, 21.2, side * 13, 6.4, 4.7, 3.8, .85);
      worn.block(x, 25.9, side * 13, 5.4, .65, 4.1, .18);
    }
  }

  function arch(mid, i) {
    const broken = i === breach;
    const point = (t, r, rise) => [mid - r * Math.cos(t), spring + rise * Math.sin(t)];
    const curve = t => point(t, radius, 13.7);
    for (let k = 0; k < sectors; k++) {
      if (broken && k >= 5 && k < sectors - 6) continue;
      const a = Math.PI * k / sectors, b = Math.PI * (k + 1) / sectors;
      const left = curve(a), right = curve(b);
      stone.slab([left, right, [right[0], deck], [left[0], deck]], 0, 21);

      // Project each voussoir separately around the vault. A shallow reveal
      // between stones leaves the continuous barrel visible in the joints.
      const key = k === (sectors - 1) / 2;
      const inset = t => point(t, radius - .35, key ? 12.6 : 13.3);
      const outer = t => point(t, radius + 2.6, key ? 17.9 : 16.7);
      const lo = a + .004, hi = b - .004;
      const ring = [inset(lo), inset(hi), outer(hi), outer(lo)];
      for (const side of [-1, 1]) {
        const material = key ? stone : (k + i) % 4 === 0 ? dark : worn;
        material.slab(ring, side * 10.9, key ? 2.8 : 1.8);
      }
    }

    // The breach ends on different joints. Break the road surface into
    // separate courses across its width so the fracture reads from above.
    for (const end of [-1, 1]) {
      const start = mid + end * bay / 2;
      const run = broken ? bay / 2 - radius * Math.cos((end < 0 ? 5 : 6) * Math.PI / sectors) : bay / 2;
      const x = d => start - d * end;
      if (broken) {
        for (let j = 0; j < 7; j++) {
          const length = run + [1.8, -.4, 2.8, 1.5, 3.2, 1, -.6][j] * (end < 0 ? 1 : .63);
          const z = (j - 3) * 3.18;
          worn.block(x(length / 2), deck, z, length, 1.95 - (j % 3) * .17, 3.18, .6);
          const h = .7 + (j * 7 % 5) * .44;
          stone.block(x(length - 2.3), deck + 1.4, z, 3.2, h + .6, 3, .6);
        }
        for (let j = 0; j < 5; j++) {
          const width = 2.8 + ((j + end + 2) % 3);
          const y = end < 0 ? 12.7 : 14;
          dark.block(x(run + width * .3), y + j % 2, (j - 2) * 4, width, deck - y - j % 2 + .25, 3.9, 1);
        }
      } else {
        stone.block(x(run / 2), deck, 0, run, 2, 22);
      }

      for (const side of [-1, 1]) {
        const length = broken ? run - (side === end ? 4.2 : 1.8) : run;
        const centre = x(length / 2), edge = side * 10.25;
        dark.block(centre, 19.85, edge, length, 1, 2.6);
        worn.block(centre, 20.85, edge, length, 1.15, 3.6);
        stone.block(centre, 22, edge, length, 2.3, 2.2);
        worn.block(centre, 24.3, edge, length, .53, 2.65);
        for (let j = 0; j < 4; j++) {
          const d = 4 + j * bay / 8;
          if (d + 2 > length) continue;
          const wear = (i * 11 + j * 7 + side + 3 * end + 5) % 9;
          const h = broken || wear < 2 ? 1.05 : 2.8;
          stone.block(x(d), 24.83, edge, 4.1, h, 2.35, .22 + wear * .08);
        }
      }
    }
  }

  for (let i = 0; i < bridge.piers; i++) {
    const x = -bridge.span / 2 + i * bay;
    pier(x);
    if (i < bridge.piers - 1) arch(x + bay / 2, i);
  }
  return { stone: stone.geometry(), dark: dark.geometry(), worn: worn.geometry() };
}
