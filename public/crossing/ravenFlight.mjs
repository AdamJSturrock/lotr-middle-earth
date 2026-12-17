// Model space is Y up, +Z forward. The spread sculpt already holds a
// pronounced dihedral. The shoulder flattens it before adding the stroke.
const { sin, cos, max, abs } = Math;

export function poseRaven(bones, { phase, flap, bank, brake, pitch }, fold, stand, clock) {
  const beat = flap * (1 - fold);
  const glide = (1 - flap) * (1 - fold);
  const recovery = max(0, cos(phase)) * beat;
  const load = sin(phase) * beat;
  const flare = brake * (1 - fold);
  const breath = sin(clock * 3.1);
  const lift = -.31 * stand - .105 * flare + .034 * beat * cos(phase - .35);

  bones.Body.rotation.x = lift;
  bones.Neck.rotation.set(-.42 * lift + pitch * .18, bank * .17, bank * .25);
  bones.Head.rotation.set(-.42 * lift + pitch * .36 + .04 * stand * breath,
    bank * .24 + stand * .48 * Math.tanh(3 * sin(clock * 1.4)), bank * .51);
  bones.Tail.rotation.set(.31 + .22 * stand - .37 * flare + .04 * glide * breath
    + .084 * beat * sin(phase - .86), -.32 * bank, bank * .21);

  for (const side of [-1, 1]) {
    const s = side > 0 ? 'L' : 'R';
    const draft = glide * (.037 * sin(clock * 2.6 + side * .58) + .016 * sin(clock * 4.9));
    const shoulder = -.615 + .63 * load + draft + .22 * flare - side * bank * .105 * (1 - fold);
    const sweep = .107 * recovery - .095 * flare + .08 * fold;

    bones['Shoulder'+s].rotation.set(-.14 * flare - .68 * fold, side * (sweep + 1.04 * fold),
      side * (shoulder + .205 * fold), 'YXZ');
    bones['Elbow'+s].rotation.set(.053 * recovery, side * (.15 * fold + .155 * recovery),
      side * (.11 * beat * sin(phase - .57) + .04 * flare), 'YXZ');
    bones['Wrist'+s].rotation.set(-.17 * recovery - .1 * flare, side * (.05 * fold + .08 * recovery),
      side * (-.074 + .28 * beat * sin(phase - 1.87) + .11 * fold), 'YXZ');
    bones['Primaries'+s].rotation.set(.12 * recovery, side * .05 * recovery,
      side * (.14 * beat * sin(phase - 2.17) - .034 + .042 * glide * sin(clock * 7.4 + side)), 'YXZ');

    const gear = max(stand, flare);
    bones['Leg'+s].rotation.x = 1.27 * (1 - gear) - .4 * stand + .06 * beat * sin(phase - 1.32);
    bones['Foot'+s].rotation.set(-.34 + .25 * gear + .082 * beat * sin(phase - 1.96), side * .12 * gear,
      side * .11 * abs(bank));
  }
}
