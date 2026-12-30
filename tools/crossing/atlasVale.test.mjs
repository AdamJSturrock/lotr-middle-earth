import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { forestDensity } from '../../public/crossing/atlasWoodlands.mjs';
import { rivers } from '../../public/crossing/atlasWaters.mjs';
import { watchHill } from '../../public/crossing/atlasWatchHill.mjs';
import { dressBasin } from '../../public/crossing/atlasBasin.mjs';
import { releaseTree } from '../../public/crossing/atlasSites.mjs';

test('the Isen descends continuously past a dry ring and between the new ridges', () => {
  const channel = rivers.find(r=>r.name === 'Isen').points.filter(([,z])=>z>=-6.4 && z<=.5);
  assert.ok(channel.length > 20);
  let last = Infinity;
  for (const [x,z,level] of channel) {
    const s = sample(x,z,{});
    assert.ok(s.isWater && Math.abs(s.y-level)<1e-6 && s.y<=last+.000001, [x,z].join());
    last = s.y;
  }
  for (let i=0;i<72;i++) {
    const a=i*Math.PI/36;
    const s=sample(.599*Math.sin(a),.599*Math.cos(a),{});
    assert.ok(!s.isWater && s.y===.29 && !s.forest);
  }
  assert.ok(sample(-1.7,-2.8,{}).y>1.2 && sample(1.7,-2.5,{}).y>1);
});

test('watch hill and ironworks keep indexed geometry within budget and release all batches', () => {
  const group = new THREE.Group();
  const vents = dressBasin(group);
  assert.ok(vents.length>10 && vents.every(v=>v.every(Number.isFinite)));
  const hillside = watchHill(THREE.TSL.uniform(0));
  group.add(hillside);
  assert.ok(hillside.geometry.attributes.sway.array.some(x=>x>0));
  const batches = group.children.length;
  let disposed = 0;
  for (const {geometry} of group.children) {
    const pos = geometry.attributes.position;
    assert.ok(pos.array.every(Number.isFinite));
    assert.ok(geometry.index.array.every(i=>i<pos.count));
    assert.ok(geometry.index.count<300000);
    geometry.addEventListener('dispose',()=>disposed++);
  }
  releaseTree(group);
  assert.equal(disposed,batches);
});

test('valley scrub survives the tree stream prescreen and leaves the ring clear', () => {
  let count=0;
  for (let i=-16;i<=16;i++) for (let j=-18;j<0;j++) {
    const x=i*.1, z=j*.1, s=sample(x,z,{});
    if (Math.hypot(x,z)<.78 || s.isWater) assert.equal(s.forest,0);
    assert.ok(s.forest<=forestDensity(x,z,.1));
    if (s.forest>.35) count++;
  }
  assert.ok(count>30);
});

test('each distant fir on the valley slopes is anchored at its own ground height', async () => {
  const { createWoodland } = await import('../../public/crossing/atlasForest.mjs');
  const scene = new THREE.Scene(), woods = createWoodland(scene,sample);
  try {
    for (let i=0;i<45;i++) woods.update(0,0,.3);
    const batch = scene.getObjectByName('Atlas valley firs');
    assert.ok(batch.count>30 && batch.count<=batch.instanceMatrix.count);
    const matrix = new THREE.Matrix4();
    for (let i=0;i<batch.count;i+=7) {
      batch.getMatrixAt(i,matrix);
      const [x,y,z] = matrix.elements.slice(12,15);
      const s = sample(x,z,{});
      assert.ok(!s.isWater && y <= s.y && s.y-y<.003);
    }
  } finally {
    woods.dispose();
  }
});

test('the flight workshops yield to wider musters without blocking the roads', async () => {
  const { createWorks } = await import('../../public/crossing/isengardWorks.mjs');
  const works = createWorks();
  try {
    for (const [filmCompact, fullCircle, batches] of [[true,false,2],[false,false,1],[false,true,0]]) {
      works.setLayout({filmCompact,fullCircle});
      assert.equal(works.children.filter(mesh=>mesh.visible).length,batches);
    }
    for (const mesh of works.children) {
      const {position,heat} = mesh.geometry.attributes;
      assert.equal(position.count,heat.count);
      assert.ok(heat.array.some(h=>h>0));
      for (let i=0;i<position.count;i++) {
        const x=position.getX(i), z=position.getZ(i);
        assert.ok(Math.hypot(x,z)<500);
        assert.ok(z<0 || Math.abs(x)>150);
      }
    }
  } finally {
    releaseTree(works);
  }
});
