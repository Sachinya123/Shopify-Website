// The 3D boutique: room, lighting, pedestals, camera choreography and picking.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GOLD, GOLD_GLOW, createBottle, createNiche, createPedestal, createSampler, radialTexture } from './objects.js';

const ROOM_RADIUS = 9;
const ROOM_HEIGHT = 6.4;
const PEDESTAL_RADIUS = 6.1;
const EYE = 1.62;

const OVERVIEW = {
  position: new THREE.Vector3(0, EYE + 0.35, 5.6),
  look: new THREE.Vector3(0, 1.1, -3),
};
const INTRO = {
  position: new THREE.Vector3(0, 5.4, 8.1),
  look: new THREE.Vector3(0, 0.4, -0.5),
};

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class World {
  constructor(canvas, items, options = {}) {
    this.canvas = canvas;
    this.items = items;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.onHover = options.onHover || (() => {});
    this.onPick = options.onPick || (() => {});
    this.onFrame = options.onFrame || (() => {});

    this.mode = 'intro';
    this.focusIndex = -1;
    this.hoverIndex = -1;
    this.wide = true;

    this.camPos = INTRO.position.clone();
    this.camLook = INTRO.look.clone();
    this.goalPos = INTRO.position.clone();
    this.goalLook = INTRO.look.clone();
    this.yaw = 0;
    this.pitch = 0;
    this.spin = 0;
    this.spinVelocity = 0;

    this.pedestals = [];
    this.pickables = [];
    this.running = false;
    this.visible = true;
    this.clock = new THREE.Clock();
  }

  /** Builds the scene. Throws when WebGL is unavailable. */
  async build(onProgress = () => {}) {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070605);
    scene.fog = new THREE.FogExp2(0x070605, 0.05);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 60);
    this.camera = camera;
    onProgress(0.1);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
    onProgress(0.25);

    this.buildRoom();
    onProgress(0.45);
    this.buildChandelier();
    this.buildPedestals();
    onProgress(0.65);
    this.buildParticles();
    onProgress(0.75);

    this.resize();
    this.applyCamera(0);
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    onProgress(1);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.bindPointer();
    this.observe();
  }

  buildRoom() {
    const { scene } = this;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(ROOM_RADIUS, 128),
      new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.16, metalness: 0.6 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // Inlaid gold rings and rays on the floor.
    [
      [2.15, 0.03],
      [4.55, 0.035],
      [7.35, 0.05],
    ].forEach(([radius, width]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius + width, 160), GOLD);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.003;
      scene.add(ring);
    });
    for (let i = 0; i < 16; i += 1) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 16) * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(0.025, 5.2), GOLD);
      ray.rotation.x = -Math.PI / 2;
      ray.position.set(0, 0.002, -4.75);
      pivot.add(ray);
      scene.add(pivot);
    }

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(ROOM_RADIUS, ROOM_RADIUS, ROOM_HEIGHT, 128, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.82, metalness: 0.05, side: THREE.BackSide })
    );
    wall.position.y = ROOM_HEIGHT / 2;
    scene.add(wall);

    // Gold cornice and skirting.
    [0.12, ROOM_HEIGHT - 0.25].forEach((y) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(ROOM_RADIUS - 0.04, 0.035, 8, 200), GOLD_GLOW);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      scene.add(band);
    });

    const ceiling = new THREE.Mesh(
      new THREE.CircleGeometry(ROOM_RADIUS, 96),
      new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: 0.9 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM_HEIGHT;
    scene.add(ceiling);

    // Round velvet ottoman in the middle of the room.
    const velvet = new THREE.MeshPhysicalMaterial({
      color: 0x3b1d19,
      roughness: 0.85,
      sheen: 1,
      sheenColor: new THREE.Color(0xb46a55),
      sheenRoughness: 0.5,
    });
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.16, 24, 96), velvet);
    seat.rotation.x = Math.PI / 2;
    seat.scale.z = 1.1;
    seat.position.y = 0.2;
    const seatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.04, 64), GOLD);
    seatBase.position.y = 0.02;
    const centreCap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 24, 16), GOLD);
    centreCap.position.y = 0.12;
    scene.add(seat, seatBase, centreCap);

    scene.add(new THREE.HemisphereLight(0xffe6c4, 0x1a120a, 0.35));
  }

  buildChandelier() {
    const group = new THREE.Group();
    group.position.y = ROOM_HEIGHT - 1.35;

    const ringMaterial = new THREE.MeshStandardMaterial({
      color: 0xe8c787,
      emissive: 0xffcf8a,
      emissiveIntensity: 1.4,
      metalness: 0.8,
      roughness: 0.3,
    });
    this.chandelierRings = [0.75, 1.15, 1.55].map((radius, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.022, 10, 120), ringMaterial);
      ring.rotation.x = Math.PI / 2 + (i - 1) * 0.18;
      ring.rotation.y = i * 0.6;
      group.add(ring);
      return ring;
    });

    const crystal = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0,
      transmission: 1,
      thickness: 0.2,
      ior: 1.7,
      envMapIntensity: 2,
    });
    const drop = new THREE.OctahedronGeometry(0.06, 0);
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      const gem = new THREE.Mesh(drop, crystal);
      gem.scale.y = 1.8;
      gem.position.set(Math.cos(angle) * 1.55, -0.35 - (i % 3) * 0.12, Math.sin(angle) * 1.55);
      group.add(gem);
    }

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 32, 16),
      new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 3 })
    );
    group.add(core);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.35, 8), GOLD);
    rod.position.y = 0.67;
    group.add(rod);

    const light = new THREE.PointLight(0xffd9a0, 28, 16, 1.6);
    group.add(light);

    this.chandelier = group;
    this.scene.add(group);
  }

  buildPedestals() {
    const { scene, items } = this;
    const shadow = radialTexture('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)');
    const count = items.length;
    const spread = Math.min(THREE.MathUtils.degToRad(250), THREE.MathUtils.degToRad(46) * Math.max(count - 1, 1));

    items.forEach((item, index) => {
      const t = count === 1 ? 0.5 : index / (count - 1);
      const angle = -spread / 2 + spread * t;
      const x = Math.sin(angle) * PEDESTAL_RADIUS;
      const z = -Math.cos(angle) * PEDESTAL_RADIUS;

      const { group, halo, topY } = createPedestal(item.glow, shadow);
      group.position.set(x, 0, z);
      group.rotation.y = -angle;
      scene.add(group);

      const product = item.sampler ? createSampler(item.samplerColors) : createBottle(item);
      product.position.set(x, topY, z);
      product.rotation.y = -angle;
      scene.add(product);

      const niche = createNiche(item.glow);
      niche.position.set(Math.sin(angle) * (ROOM_RADIUS - 0.08), 0, -Math.cos(angle) * (ROOM_RADIUS - 0.08));
      niche.lookAt(0, 0, 0);
      scene.add(niche);

      const spot = new THREE.SpotLight(0xfff0d4, 38, 8, 0.36, 0.75, 1.5);
      spot.position.set(x * 0.78, ROOM_HEIGHT - 0.3, z * 0.78);
      spot.target.position.set(x, topY + 0.3, z);
      scene.add(spot, spot.target);

      const glow = new THREE.PointLight(new THREE.Color(item.glow), 3.5, 3, 2);
      glow.position.set(Math.sin(angle) * (ROOM_RADIUS - 0.6), 1.6, -Math.cos(angle) * (ROOM_RADIUS - 0.6));
      scene.add(glow);

      const pick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.62, 2.1, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      pick.position.set(x, 1.05, z);
      pick.userData.index = index;
      scene.add(pick);
      this.pickables.push(pick);

      this.pedestals.push({
        angle,
        position: new THREE.Vector3(x, 0, z),
        top: new THREE.Vector3(x, topY, z),
        label: new THREE.Vector3(x, topY + 1.05, z),
        product,
        baseRotation: -angle,
        halo,
        glow: 0,
      });
    });
  }

  buildParticles() {
    const count = 650;
    const positions = new Float32Array(count * 3);
    this.particleSpeed = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const r = Math.sqrt(Math.random()) * (ROOM_RADIUS - 0.6);
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.random() * (ROOM_HEIGHT - 0.4);
      positions[i * 3 + 2] = Math.sin(a) * r;
      this.particleSpeed[i] = 0.04 + Math.random() * 0.12;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      size: 0.045,
      map: radialTexture('rgba(255,225,170,1)', 'rgba(255,225,170,0)'),
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xffe3b0,
    });
    this.particles = new THREE.Points(geometry, material);
    this.scene.add(this.particles);
  }

  // --- Camera choreography -------------------------------------------------

  enter() {
    this.mode = 'overview';
    this.setGoal(OVERVIEW.position, OVERVIEW.look);
    if (this.reducedMotion) this.snap();
  }

  overview() {
    this.mode = 'overview';
    this.focusIndex = -1;
    this.setGoal(OVERVIEW.position, OVERVIEW.look);
  }

  focus(index) {
    const pedestal = this.pedestals[index];
    if (!pedestal) return;
    this.mode = 'focus';
    this.focusIndex = index;
    this.spin = 0;
    this.spinVelocity = 0;

    const toCentre = tmpV.copy(pedestal.position).setY(0).normalize().negate();
    const position = pedestal.top
      .clone()
      .addScaledVector(toCentre, this.wide ? 2.35 : 2.9)
      .setY(EYE + 0.05);
    const look = pedestal.top.clone().setY(pedestal.top.y + 0.36);

    const forward = tmpV2.copy(look).sub(position).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    if (this.wide) look.addScaledVector(right, 0.42);
    else look.y -= 0.72;

    this.setGoal(position, look);
  }

  setGoal(position, look) {
    this.goalPos.copy(position);
    this.goalLook.copy(look);
  }

  snap() {
    this.camPos.copy(this.goalPos);
    this.camLook.copy(this.goalLook);
  }

  setWide(wide) {
    this.wide = wide;
    if (this.mode === 'focus') this.focus(this.focusIndex);
  }

  applyCamera(dt) {
    const ease = this.mode === 'overview' && this.camPos.y > EYE + 1 ? 1.4 : 2.6;
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * ease);
    this.camPos.lerp(this.goalPos, k);
    this.camLook.lerp(this.goalLook, k);

    if (this.mode !== 'overview' || !this.dragging) {
      const back = 1 - Math.exp(-dt * (this.mode === 'focus' ? 4 : 0.6));
      if (this.mode === 'focus') {
        this.yaw += (0 - this.yaw) * back;
        this.pitch += (0 - this.pitch) * back;
      }
    }

    const dir = tmpV.copy(this.camLook).sub(this.camPos);
    const distance = dir.length();
    dir.normalize();
    dir.applyAxisAngle(UP, this.yaw);
    const right = tmpV2.crossVectors(dir, UP).normalize();
    dir.applyAxisAngle(right, this.pitch);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camPos.x + dir.x * distance, this.camPos.y + dir.y * distance, this.camPos.z + dir.z * distance);
  }

  // --- Input ---------------------------------------------------------------

  bindPointer() {
    const { canvas } = this;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let moved = 0;

    canvas.addEventListener('pointerdown', (event) => {
      if (this.mode === 'intro') return;
      this.dragging = true;
      moved = 0;
      startX = lastX = event.clientX;
      startY = lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (this.mode === 'intro') return;
      if (this.dragging) {
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        lastX = event.clientX;
        lastY = event.clientY;
        moved = Math.max(moved, Math.hypot(event.clientX - startX, event.clientY - startY));
        if (this.mode === 'focus') {
          this.spinVelocity = dx * 0.012;
          this.spin += dx * 0.012;
        } else {
          this.yaw = THREE.MathUtils.clamp(this.yaw - dx * 0.0042, -1.25, 1.25);
          this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0032, -0.32, 0.28);
        }
        return;
      }
      this.updateHover(event);
    });

    const end = (event) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (moved < 6) {
        const index = this.pick(event);
        if (index >= 0) this.onPick(index);
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', () => {
      this.dragging = false;
    });
    canvas.addEventListener('pointerleave', () => this.setHover(-1));
  }

  pick(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    return hit ? hit.object.userData.index : -1;
  }

  updateHover(event) {
    if (event.pointerType === 'touch') return;
    this.setHover(this.pick(event));
  }

  setHover(index) {
    if (index === this.hoverIndex) return;
    this.hoverIndex = index;
    this.canvas.style.cursor = index >= 0 ? 'pointer' : '';
    this.onHover(index);
  }

  // --- Loop ----------------------------------------------------------------

  resize() {
    const { canvas, renderer, camera } = this;
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = width < 700 ? 62 : 52;
    camera.updateProjectionMatrix();
  }

  observe() {
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
    }).observe(this.canvas);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const tick = () => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      if (!this.visible || document.hidden) {
        this.clock.getDelta();
        return;
      }
      this.update(Math.min(this.clock.getDelta(), 0.05));
      this.renderer.render(this.scene, this.camera);
      this.onFrame();
    };
    requestAnimationFrame(tick);
  }

  update(dt) {
    const time = this.clock.elapsedTime;
    const motion = this.reducedMotion ? 0.2 : 1;
    this.applyCamera(dt);

    this.chandelierRings.forEach((ring, i) => {
      ring.rotation.z += dt * 0.08 * (i % 2 ? -1 : 1) * motion;
    });

    this.pedestals.forEach((pedestal, i) => {
      const focused = i === this.focusIndex;
      const target = focused ? 1 : i === this.hoverIndex ? 0.6 : 0;
      pedestal.glow += (target - pedestal.glow) * (1 - Math.exp(-dt * 6));
      pedestal.halo.emissiveIntensity = 0.45 + pedestal.glow * 2.2 + Math.sin(time * 2 + i) * 0.08;

      const lift = pedestal.glow * 0.06 + Math.sin(time * 1.4 + i) * 0.012 * motion;
      pedestal.product.position.y = pedestal.top.y + lift;

      if (focused) {
        if (!this.dragging) {
          this.spinVelocity *= Math.exp(-dt * 2.5);
          this.spin += this.spinVelocity + dt * 0.25 * motion;
        }
        pedestal.product.rotation.y = pedestal.baseRotation + this.spin;
      } else {
        const rest = pedestal.baseRotation + Math.sin(time * 0.5 + i) * 0.25 * motion;
        pedestal.product.rotation.y += (rest - pedestal.product.rotation.y) * (1 - Math.exp(-dt * 2));
      }
    });

    const positions = this.particles.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      let y = positions.getY(i) + this.particleSpeed[i] * dt * motion;
      if (y > ROOM_HEIGHT - 0.3) y = 0.05;
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
  }

  /** Screen position for a pedestal label, or null when behind the camera. */
  labelPosition(index, out = { x: 0, y: 0, scale: 1 }) {
    const pedestal = this.pedestals[index];
    const point = tmpV.copy(pedestal.label);
    const distance = point.distanceTo(this.camera.position);
    point.project(this.camera);
    if (point.z > 1 || point.z < -1) return null;
    const rect = this.canvas.getBoundingClientRect();
    out.x = ((point.x + 1) / 2) * rect.width;
    out.y = ((1 - point.y) / 2) * rect.height;
    out.scale = THREE.MathUtils.clamp(5 / distance, 0.6, 1.1);
    return out;
  }
}
