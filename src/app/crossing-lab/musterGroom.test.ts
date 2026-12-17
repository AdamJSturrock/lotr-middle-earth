import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Bone, CustomBlending, Group, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor,
  PerspectiveCamera, ReverseSubtractEquation, SphereGeometry, SrcAlphaFactor, type Material,
} from 'three';
import { darkSides, darkWisps, silverBack, silverFront } from '../../../public/crossing/musterGroomGuides.mjs';
import { buildHeroStrandHair } from '../../../public/crossing/strandHair.mjs';

test('baked locks start on the expected side and stay continuous in head space', () => {
  for (const guides of [silverFront, silverBack, darkSides, darkWisps]) {
    assert.ok(guides.length > 0 && guides.length % 2 === 0);
    guides.forEach((path, index) => {
      assert.equal(path.length, 13 * 3);
      assert.equal(Math.sign(path[0]), index % 2 ? -1 : 1);
      assert.ok(path[1] > 80 && path[1] < 160);
      for (let i = 3; i < path.length; i += 3) {
        const step = Math.hypot(path[i] - path[i - 3], path[i + 1] - path[i - 2], path[i + 2] - path[i - 1]);
        assert.ok(step > 0 && step < 120, `unexpected guide step of ${step} mm`);
      }
    });
  }
});

test('front and back drapes clear opposite sides of the shoulders and dark curls reach the collar', () => {
  for (const path of silverFront) assert.ok(path.at(-1)! > 120 && path.at(-2)! < -300);
  for (const path of silverBack) assert.ok(path.at(-1)! < -120 && path.at(-2)! < -300);
  for (const path of darkSides) assert.ok(path.at(-2)! < -90 && Math.abs(path.at(-3)!) > 90);
  for (const path of darkWisps) assert.ok(Math.abs(path[0]) >= 45 && path.at(-2)! > -90);
});

function fittedHead() {
  const root = new Group();
  const head = new Bone();
  head.name = 'Head';
  root.add(head);
  const material = new MeshBasicMaterial();
  const surface = new Mesh(new SphereGeometry(1, 14, 10).scale(0.070, 0.10, 0.092).translate(0, 0.05, 0.023), material);
  surface.name = 'HeadSurface';
  // Stand in for an imported head with a validated upper lip seam.
  surface.userData.musterLipRig = { upper: [124], corners: [123, 125] };
  const cards = new Mesh(undefined, material);
  cards.name = 'HairCards';
  head.add(surface, cards);
  return { root, head, material, surface, cards };
}

for (const isSaruman of [true, false]) {
  test(`${isSaruman ? 'Silver' : 'Dark'} fitted paths take 24 samples without moving roots or adding triangles`, () => {
    const { root, surface, cards, material } = fittedHead();
    const family = isSaruman ? 'silverFront' : 'darkSides';
    const edited = (isSaruman ? silverFront : darkSides).map(path =>
      Float32Array.from({ length: 72 }, (_, k) => {
        const t = Math.floor(k / 3) / 23;
        const u = t * 12, j = Math.min(11, Math.floor(u));
        const axis = k % 3, a = 3 * j + axis;
        return path[a] + (path[a + 3] - path[a]) * (u - j) + (axis === 0 ? 12 * t : 0);
      }));
    const sample = (paths?: Float32Array[]) => {
      const groom = buildHeroStrandHair(root, { isSaruman, guidePaths: { [family]: paths } });
      try {
        const geo = (groom.group.children[0] as Mesh).geometry;
        return { xyz: geo.getAttribute('position').array.slice(), data: geo.getAttribute('aStrandData') };
      } finally {
        groom.dispose();
      }
    };
    try {
      const base = sample();
      const fit = sample(edited);
      assert.equal(fit.xyz.length, base.xyz.length);
      let moved = 0;
      for (let i = 0; i < base.xyz.length; i++) {
        assert.ok(Number.isFinite(fit.xyz[i]));
        if (base.data.getX(Math.floor(i / 3)) === 0) assert.equal(fit.xyz[i], base.xyz[i]);
        if (Math.abs(fit.xyz[i] - base.xyz[i]) > 0.001) moved++;
      }
      assert.ok(moved > 500, 'the edited guide must affect visible locks');
      edited[0][7] = Number.NaN;
      assert.deepEqual(sample(edited).xyz, base.xyz, 'fall back to the corresponding original family');
    } finally {
      surface.geometry.dispose();
      cards.geometry.dispose();
      material.dispose();
    }
  });

  test(`${isSaruman ? 'Silver' : 'Dark'} fitted hair follows the head and reuses geometry through zooms`, () => {
    const { root, head, material, surface, cards } = fittedHead();
    const groom = buildHeroStrandHair(root, { isSaruman, writeHairTransmittance: true });
    try {
      assert.equal(groom.group.parent, head);
      assert.equal(cards.visible, false);
      assert.equal(groom.stats.drawCalls, isSaruman ? 2 : 1);
      const parts = groom.group.children as Mesh[];
      assert.equal(parts.length, groom.stats.drawCalls);
      const buffers = parts.map(part => part.geometry.getAttribute('position'));
      for (const buffer of buffers) {
        assert.ok(buffer.count > 0 && buffer.array.every(Number.isFinite));
      }
      if (isSaruman) {
        // The daylight veil must see only the light transmitted between
        // strands. Keep ordinary source-over colour and no depth writes.
        assert.ok(groom.group.renderOrder > 3, 'sky and haze must be drawn before silver hair');
        for (const part of parts) {
          const mat = part.material as Material;
          assert.equal(mat.depthTest, true);
          assert.equal(mat.depthWrite, false);
          assert.equal(mat.blending, CustomBlending);
          assert.equal(mat.blendSrc, SrcAlphaFactor);
          assert.equal(mat.blendDst, OneMinusSrcAlphaFactor);
          assert.equal(mat.blendEquationAlpha, ReverseSubtractEquation);
          assert.equal(mat.blendSrcAlpha, OneFactor);
          assert.equal(mat.blendDstAlpha, OneMinusSrcAlphaFactor);
        }
        // Intersect the soft undercoat with horizontal planes from the ear
        // down to the nape. Check both the ear and the join to the back.
        const hair = parts.find(part => part.name === 'Saruman_StrandHair')!.geometry;
        const xyz = hair.getAttribute('position'), strands = hair.getAttribute('aStrandData');
        for (const height of [0.046, 0.015, -0.022, -0.054]) {
          const bands = [0, 0, 0, 0];
          const outerEar = [0, 0];
          for (let i = 0; i + 2 < xyz.count; i += 2) {
            if (strands.getZ(i) >= 0 || strands.getX(i + 2) === 0) continue;
            const y0 = xyz.getY(i), y1 = xyz.getY(i + 2);
            if (y0 <= height || y1 > height) continue;
            const f = (y0 - height) / (y0 - y1);
            const x = xyz.getX(i) * (1 - f) + xyz.getX(i + 2) * f;
            const z = xyz.getZ(i) * (1 - f) + xyz.getZ(i + 2) * f;
            if (z > 0.025 || Math.abs(x) < 0.045 || Math.abs(x) > 0.100) continue;
            bands[(x < 0 ? 0 : 2) + Number(Math.abs(x) > 0.072)]++;
            if (Math.abs(x) >= 0.085 && z < 0.010) outerEar[Number(x > 0)]++;
          }
          if (height >= -0.022) assert.ok(outerEar.every(n => n >= 4), `ear tips at ${height} m: ${outerEar}`);
          assert.ok(bands.every(n => n >= 6), `exposed ear at ${height} m: ${bands}`);
        }
        const beard = parts.find(part => part.name === 'Saruman_StrandBeard')!.geometry;
        const p = beard.getAttribute('position'), data = beard.getAttribute('aStrandData');
        const sides = [0, 0];
        for (let i = 0; i < p.count; i++) {
          if (data.getX(i) !== 0 || data.getY(i) < 0) continue;
          if (p.getY(i) > 0.040 && Math.abs(p.getX(i)) > 0.045) sides[Number(p.getX(i) > 0)]++;
        }
        assert.ok(sides.every(n => n >= 100), 'sideburn roots must extend above both cheekbones');

        // Inspect both edges of each long ribbon. Short moustache and lip
        // hairs stay grey even at their ends.
        const pigment = beard.getAttribute('aBeardSilver');
        const stride = 2 * (beard.userData.indicesPerStrand / 6 + 1);
        let longLocks = 0;
        for (let root = 0; root < p.count; root += stride) {
          const tip = root + stride - 2;
          if (p.getY(tip) >= 0) assert.ok(pigment.getX(tip) < 0.2);
          if (p.getY(tip) > -0.19) continue;
          longLocks++;
          assert.ok(pigment.getX(root) < 0.5 && pigment.getX(tip) > 0.95);
          for (let j = root; j <= tip; j += 2) {
            assert.equal(pigment.getX(j), pigment.getX(j + 1));
            if (j === root) continue;
            const step = pigment.getX(j) - pigment.getX(j - 2);
            assert.ok(step >= 0 && step < 0.36, 'the beard must brighten gradually along each lock');
          }
        }
        assert.ok(longLocks > 1000);
      } else {
        // Only dense cores count towards temple coverage. A few loose
        // wisps behind the ear still leave a visible strip of bare scalp.
        const hair = parts[0].geometry;
        const p = hair.getAttribute('position'), data = hair.getAttribute('aStrandData');
        for (const height of [0.09, 0.07, 0.05]) {
          const cores = [0, 0];
          for (let i = 0; i + 2 < p.count; i += 2) {
            if (data.getZ(i) >= 0 || data.getX(i + 2) === 0) continue;
            const y0 = p.getY(i), y1 = p.getY(i + 2);
            if (y0 < height || y1 >= height) continue;
            const f = (y0 - height) / (y0 - y1);
            const x = p.getX(i) * (1 - f) + p.getX(i + 2) * f;
            const z = p.getZ(i) * (1 - f) + p.getZ(i + 2) * f;
            if (Math.abs(x) > 0.068 && z > 0.018) cores[Number(x > 0)]++;
          }
          assert.ok(cores.every(n => n >= 8), `thin temple at ${height} m: ${cores}`);
        }
      }
      const camera = new PerspectiveCamera(45);
      if (isSaruman) {
        const geo = parts.find(part => part.name === 'Saruman_StrandHair')!.geometry;
        const index = geo.index!;
        const original = index.array.slice();
        const sorted = (indices: ArrayLike<number>) => Uint32Array.from(indices).sort();
        // A change of viewing direction or detail can reorder triangles,
        // but the visible set must stay the same. Turns back restore it.
        for (const z of [-1, -7, -4]) {
          camera.position.z = z;
          groom.update(1 / 30, 33.2, 0.5, 0, camera);
          const n = geo.drawRange.count;
          assert.ok(n > 0);
          if (z === -7) assert.ok(n < index.count);
          else assert.equal(n, index.count, 'walking and close shots retain the same locks');
          assert.notDeepEqual(index.array.slice(0, 12), original.slice(0, 12));
          assert.deepEqual(sorted(index.array.slice(0, n)), sorted(original.slice(0, n)));
          // A break in the draw order partway down a strand shows up as
          // a horizontal step in its highlight during a head turn.
          const stride = geo.userData.indicesPerStrand;
          for (let i = 0; i < n; i += stride) {
            const offset = index.array[i];
            for (let j = 0; j < stride; j++) assert.equal(index.array[i + j] - offset, original[j]);
          }
          const version = index.version;
          groom.update(1 / 30, 33.3, 0.7, 0, camera);
          assert.equal(index.version, version, 'a steady camera should not upload the index again');
        }
        // Arrive at a two-degree rear view through a slow pan, then seek
        // directly to it after a front close-up. The same locks must win.
        const angle = 2 * Math.PI / 180;
        camera.position.set(Math.sin(angle), 0, -Math.cos(angle));
        groom.update(1 / 30, 11.9, 0, 0, camera);
        const playback = index.array.slice();
        camera.position.set(0, 0, 1);
        groom.update(1 / 30, 53.4, 0.7, 0, camera);
        assert.deepEqual(index.array, original);
        camera.position.set(Math.sin(angle), 0, -Math.cos(angle));
        groom.update(0, 11.9, 0, 0, camera);
        assert.deepEqual(index.array, playback, 'a seek must reproduce the playback order');
        camera.position.x = 0;
      }
      for (const distance of [1, 500, 1]) {
        camera.position.z = distance;
        groom.update(1 / 30, 53.4, 0.7, 0.9, camera);
        assert.equal(groom.group.visible, distance === 1);
        parts.forEach(({ geometry }, i) => {
          assert.equal(geometry.getAttribute('position'), buffers[i]);
          assert.equal(geometry.drawRange.count, distance === 1 ? geometry.index!.count : 0);
        });
      }
    } finally {
      groom.dispose();
      surface.geometry.dispose();
      cards.geometry.dispose();
      material.dispose();
    }
    assert.equal(groom.group.parent, null);
    assert.equal(cards.visible, true);
  });
}
