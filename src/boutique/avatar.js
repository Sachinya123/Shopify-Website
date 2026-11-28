// The shopper: a stylised guest in a long evening coat with a procedural walk
// cycle. Built from primitives so it stays light and needs no model download.
import * as THREE from 'three';
import { GOLD, radialTexture } from './objects.js';

const COAT = new THREE.MeshPhysicalMaterial({
  color: 0x16131a,
  roughness: 0.62,
  sheen: 0.7,
  sheenColor: new THREE.Color(0x7d6a8c),
  sheenRoughness: 0.55,
});
const TROUSERS = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.72 });
const SKIN = new THREE.MeshStandardMaterial({ color: 0xc99c7c, roughness: 0.55 });
const HAIR = new THREE.MeshStandardMaterial({ color: 0x18110d, roughness: 0.45 });
const SHOE = new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.18, metalness: 0.35 });

function capsule(radius, length, material) {
  return new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), material);
}

/** Two-segment limb hanging down from its root; `joint` is the knee/elbow. */
function limb(upper, lower, r1, r2, material) {
  const root = new THREE.Group();
  const a = capsule(r1, upper - r1, material);
  a.position.y = -upper / 2;
  const joint = new THREE.Group();
  joint.position.y = -upper;
  const b = capsule(r2, lower - r2, material);
  b.position.y = -lower / 2;
  joint.add(b);
  root.add(a, joint);
  return { root, joint };
}

/** Returns { group, update(dt, speed) }. The group stands on y=0 facing +z. */
export function createAvatar() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(0,0,0,0.7)', 'rgba(0,0,0,0)'),
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  group.add(shadow);

  const legs = [-1, 1].map((side) => {
    const leg = limb(0.44, 0.44, 0.068, 0.056, TROUSERS);
    leg.root.position.set(side * 0.095, 0.92, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.25), SHOE);
    foot.position.set(0, -0.45, 0.05);
    leg.joint.add(foot);
    body.add(leg.root);
    return leg;
  });

  const torso = new THREE.Group();
  torso.position.y = 0.92;
  body.add(torso);

  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.24, 0.86, 32), COAT);
  coat.position.y = 0.1;
  const shoulders = capsule(0.078, 0.29, COAT);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.y = 0.5;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 8, 48), GOLD);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.12;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.02, 10, 32), GOLD);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.585;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 16), SKIN);
  neck.position.y = 0.62;
  torso.add(coat, shoulders, belt, collar, neck);

  const head = new THREE.Group();
  head.position.y = 0.74;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 20), SKIN);
  face.scale.set(0.92, 1.08, 0.98);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.113, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), HAIR);
  hair.position.set(0, 0.012, -0.012);
  hair.rotation.x = -0.25;
  head.add(face, hair);
  torso.add(head);

  const arms = [-1, 1].map((side) => {
    const arm = limb(0.28, 0.27, 0.052, 0.044, COAT);
    arm.root.position.set(side * 0.225, 0.5, 0);
    arm.root.rotation.z = side * 0.09;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 12), SKIN);
    hand.position.y = -0.29;
    arm.joint.add(hand);
    torso.add(arm.root);
    return arm;
  });

  let phase = 0;
  let amp = 0;
  let time = 0;

  function update(dt, speed) {
    time += dt;
    amp += (Math.min(speed / 1.9, 1) - amp) * (1 - Math.exp(-dt * 8));
    phase += dt * speed * 4.6;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    legs[0].root.rotation.x = -s * 0.55 * amp;
    legs[1].root.rotation.x = s * 0.55 * amp;
    legs[0].joint.rotation.x = Math.max(0, c) * 0.95 * amp;
    legs[1].joint.rotation.x = Math.max(0, -c) * 0.95 * amp;

    arms[0].root.rotation.x = s * 0.5 * amp;
    arms[1].root.rotation.x = -s * 0.5 * amp;
    arms.forEach((arm) => {
      arm.joint.rotation.x = -0.18 - 0.25 * amp;
    });

    body.position.y = Math.abs(c) * 0.03 * amp;
    torso.rotation.y = s * 0.07 * amp;
    torso.rotation.x = 0.05 * amp;

    const idle = 1 - amp;
    torso.scale.setScalar(1 + Math.sin(time * 1.8) * 0.006 * idle);
    head.rotation.y = Math.sin(time * 0.55) * 0.35 * idle;
  }

  return { group, update };
}
