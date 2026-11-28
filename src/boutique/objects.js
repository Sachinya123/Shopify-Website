// Meshes for the virtual boutique: bottles, the discovery-set box, pedestals
// and the decorative arches. Everything is procedural (no model files) so the
// whole store ships as one small script.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const GOLD = new THREE.MeshStandardMaterial({ color: 0xd2ad6a, metalness: 1, roughness: 0.22 });
export const GOLD_GLOW = new THREE.MeshStandardMaterial({
  color: 0xd2ad6a,
  metalness: 0.9,
  roughness: 0.3,
  emissive: 0xffc777,
  emissiveIntensity: 0.55,
});

const BLACK_GLOSS = new THREE.MeshPhysicalMaterial({
  color: 0x0b0a09,
  roughness: 0.18,
  metalness: 0.1,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
});

function glassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.04,
    metalness: 0,
    transmission: 1,
    thickness: 0.35,
    ior: 1.5,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });
}

function liquidMaterial(color) {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: 0.2,
    metalness: 0,
    clearcoat: 0.6,
    emissive: c,
    emissiveIntensity: 0.12,
  });
}

/** Black and gold front label drawn on a canvas. */
function labelTexture(name, sub) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0a09';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 484, 292);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(26, 26, 460, 268);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d8c08a';
  ctx.font = '500 26px Georgia, "Times New Roman", serif';
  ctx.letterSpacing = '10px';
  ctx.fillText('MAISON AURA', 256, 92);
  ctx.fillRect(206, 112, 100, 2);
  ctx.fillStyle = '#f4efe6';
  const size = name.length > 12 ? 40 : 50;
  ctx.font = `400 ${size}px Georgia, "Times New Roman", serif`;
  ctx.letterSpacing = '4px';
  ctx.fillText(name.toUpperCase(), 256, 190);
  ctx.fillStyle = '#a99a7a';
  ctx.font = '400 20px Georgia, serif';
  ctx.letterSpacing = '8px';
  ctx.fillText(sub.toUpperCase(), 256, 244);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Soft round sprite used for particles and contact shadows. */
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A rectangular flacon with liquid, label, gold neck and black cap. */
export function createBottle({ liquid, name, sub }) {
  const group = new THREE.Group();
  const W = 0.46;
  const H = 0.62;
  const D = 0.24;

  const glass = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.05), glassMaterial());
  glass.position.y = H / 2;

  const fill = new THREE.Mesh(new RoundedBoxGeometry(W * 0.84, H * 0.76, D * 0.7, 3, 0.035), liquidMaterial(liquid));
  fill.position.y = H * 0.42;

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 0.64, H * 0.4),
    new THREE.MeshStandardMaterial({ map: labelTexture(name, sub), roughness: 0.45, metalness: 0.15 })
  );
  label.position.set(0, H * 0.47, D / 2 + 0.003);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.08, 32), GOLD);
  neck.position.y = H + 0.04;

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.035, 48), GOLD);
  band.position.y = H + 0.095;

  const cap = new THREE.Mesh(new RoundedBoxGeometry(0.25, 0.27, 0.25, 4, 0.035), BLACK_GLOSS);
  cap.position.y = H + 0.112 + 0.135;

  group.add(fill, glass, label, neck, band, cap);
  return group;
}

/** Discovery set: an open gift box holding one mini vial per fragrance. */
export function createSampler(colors) {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.16, 0.42, 3, 0.02), BLACK_GLOSS);
  box.position.y = 0.08;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.012, 0.43), GOLD);
  trim.position.y = 0.155;

  const lid = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.42, 0.04, 3, 0.015), BLACK_GLOSS);
  lid.position.set(0, 0.36, -0.24);
  lid.rotation.x = -0.28;
  const lidLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.3),
    new THREE.MeshStandardMaterial({ map: labelTexture('Discovery', '5 signatures'), roughness: 0.45 })
  );
  lidLabel.position.set(0, 0, 0.022);
  lid.add(lidLabel);

  const list = colors.length ? colors : ['#c9a45c'];
  list.slice(0, 6).forEach((color, i, all) => {
    const x = (i - (all.length - 1) / 2) * 0.15;
    const vial = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 24), glassMaterial());
    glass.position.y = 0.15;
    const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 24), liquidMaterial(color));
    fill.position.y = 0.12;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 24), GOLD);
    cap.position.y = 0.335;
    vial.add(fill, glass, cap);
    vial.position.set(x, 0.1, 0.02);
    group.add(vial);
  });

  group.add(box, trim, lid);
  return group;
}

/** Marble column with gold rings, a glowing halo and a contact shadow. */
export function createPedestal(glowColor, shadowTexture) {
  const group = new THREE.Group();
  const marble = new THREE.MeshPhysicalMaterial({
    color: 0xece5d8,
    roughness: 0.3,
    metalness: 0,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
  });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 1.02, 64), marble);
  column.position.y = 0.51;

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.045, 64), GOLD);
  top.position.y = 1.04;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 64), GOLD);
  foot.position.y = 0.025;

  const haloMaterial = new THREE.MeshStandardMaterial({
    color: glowColor,
    emissive: glowColor,
    emissiveIntensity: 0.6,
    metalness: 0.3,
    roughness: 0.4,
  });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.012, 12, 96), haloMaterial);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.02;

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.85 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;

  group.add(shadow, column, top, foot, halo);
  return { group, halo: haloMaterial, topY: 1.065 };
}

/** Arch path (two legs and a semicircle) used for the niche frames. */
class ArchCurve extends THREE.Curve {
  constructor(width, legHeight) {
    super();
    this.w = width;
    this.h = legHeight;
    const arc = Math.PI * width;
    this.total = legHeight * 2 + arc;
    this.legT = legHeight / this.total;
    this.arcT = arc / this.total;
  }

  getPoint(t, target = new THREE.Vector3()) {
    const { w, h, legT, arcT } = this;
    if (t < legT) return target.set(-w, (t / legT) * h, 0);
    if (t < legT + arcT) {
      const a = Math.PI - ((t - legT) / arcT) * Math.PI;
      return target.set(Math.cos(a) * w, h + Math.sin(a) * w, 0);
    }
    return target.set(w, h - ((t - legT - arcT) / legT) * h, 0);
  }
}

/** Tall arched niche with a coloured back glow, set into the wall. */
export function createNiche(glowColor) {
  const group = new THREE.Group();
  const w = 0.95;
  const h = 2.6;

  const shape = new THREE.Shape();
  shape.moveTo(-w, 0);
  shape.lineTo(-w, h);
  shape.absarc(0, h, w, Math.PI, 0, true);
  shape.lineTo(w, 0);
  shape.lineTo(-w, 0);

  const color = new THREE.Color(glowColor);
  const back = new THREE.Mesh(
    new THREE.ShapeGeometry(shape, 48),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x120d0a),
      emissive: color,
      emissiveIntensity: 0.16,
      roughness: 0.9,
    })
  );

  const frame = new THREE.Mesh(new THREE.TubeGeometry(new ArchCurve(w, h), 120, 0.03, 8, false), GOLD_GLOW);
  frame.position.z = 0.01;

  group.add(back, frame);
  return group;
}
