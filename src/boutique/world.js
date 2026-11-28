// The 3D boutique: room, lighting, pedestals, camera choreography and picking.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GOLD, GOLD_GLOW, createBottle, createNiche, createPedestal, createSampler, radialTexture } from './objects.js';
import { createAvatar } from './avatar.js';

const ROOM_RADIUS = 9;
const ROOM_HEIGHT = 6.4;
const PEDESTAL_RADIUS = 6.1;
const EYE = 1.62;

// The entrance: a gap in the round wall at +z, a gilded double door and a
// short carpeted hall behind it where the visit starts.
const DOOR_GAP = 0.18;
const GATE_Z = ROOM_RADIUS * Math.cos(DOOR_GAP);
const HALL_END = 15.6;
const HALL_HALF_WIDTH = 1.85;
const DOOR_WIDTH = 1.52;
const DOOR_HEIGHT = 3.86;
const HALL_HEIGHT = DOOR_HEIGHT + 0.34;

const INTRO = {
  position: new THREE.Vector3(0, 1.85, 14.9),
  look: new THREE.Vector3(0, 1.95, GATE_Z),
};
const AVATAR_START = new THREE.Vector3(0, 0, 12.2);
const WALK_RADIUS = 8.1;
// Cursor targets stay on the shop floor in front of the pedestals, never
// behind them by the walls.
const POINTER_RADIUS = PEDESTAL_RADIUS - 1.0;
// Where the shopper stands to look at a hovered product.
const BROWSE_DISTANCE = 1.35;
const MAX_SPEED = 2.1;

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FLOOR = new THREE.Plane(UP, 0);

function dampAngle(from, to, k) {
  const diff = ((((to - from + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return from + diff * (1 - Math.exp(-k));
}

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Gold-on-black name plate for the door lintel. */
function signTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 168;
  const g = canvas.getContext('2d');
  g.fillStyle = '#0b0908';
  g.fillRect(0, 0, 1024, 168);
  g.strokeStyle = '#c9a45c';
  g.lineWidth = 4;
  g.strokeRect(12, 12, 1000, 144);
  g.strokeRect(24, 24, 976, 120);
  const label = String(text || '').toUpperCase();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = '14px';
  let size = 82;
  do {
    g.font = `400 ${size}px Georgia, "Times New Roman", serif`;
    size -= 4;
  } while (g.measureText(label).width > 900 && size > 30);
  const gradient = g.createLinearGradient(0, 40, 0, 130);
  gradient.addColorStop(0, '#fff1c9');
  gradient.addColorStop(1, '#c9a45c');
  g.fillStyle = gradient;
  g.fillText(label, 512, 90);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class World {
  constructor(canvas, items, options = {}) {
    this.canvas = canvas;
    this.items = items;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.onHover = options.onHover || (() => {});
    this.onPick = options.onPick || (() => {});
    this.onFrame = options.onFrame || (() => {});
    this.brand = options.brand || '';
    this.onDoor = options.onDoor || (() => {});
    this.onFirstMove = options.onFirstMove || (() => {});

    // hall → door (asking push/pull) → explore ⇄ focus
    this.mode = 'hall';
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
    // Circles the shopper walks around: the ottoman, then one per pedestal.
    this.obstacles = [{ x: 0, z: 0, r: 1.05 }];
    this.orbit = 0;
    this.followDir = new THREE.Vector3(0, 0, -1);
    this.walkTarget = null;
    this.faceHeading = null;
    this.heading = Math.PI;
    this.speed = 0;
    this.inside = false;
    this.moved = false;
    this.lockHeading = null;
    this.doorKind = 'push';
    this.doorDelay = 0;
    this.doorOpen = 0;
    this.doorGoal = 0;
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
    this.buildEntrance();
    this.buildAvatar();
    onProgress(0.45);
    this.buildChandelier();
    this.buildPedestals();
    onProgress(0.65);
    this.buildParticles();
    onProgress(0.75);

    this.resize();
    this.followGoal(1);
    this.snap();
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
      new THREE.CylinderGeometry(ROOM_RADIUS, ROOM_RADIUS, ROOM_HEIGHT, 128, 1, true, DOOR_GAP, Math.PI * 2 - DOOR_GAP * 2),
      new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.82, metalness: 0.05, side: THREE.BackSide })
    );
    wall.position.y = ROOM_HEIGHT / 2;
    scene.add(wall);

    // Gold cornice and skirting.
    [0.12, ROOM_HEIGHT - 0.25].forEach((y, i) => {
      // The skirting stops at the doorway; the cornice runs above the door.
      const arc = i === 0 ? Math.PI * 2 - DOOR_GAP * 2 : Math.PI * 2;
      const band = new THREE.Mesh(new THREE.TorusGeometry(ROOM_RADIUS - 0.04, 0.035, 8, 200, arc), GOLD_GLOW);
      band.rotation.set(Math.PI / 2, 0, Math.PI / 2 + DOOR_GAP);
      band.position.y = y;
      scene.add(band);
    });
    this.wallMaterial = wall.material;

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

  buildEntrance() {
    const { scene } = this;
    const hallLength = HALL_END - GATE_Z;
    const hallCentre = GATE_Z + hallLength / 2;
    const hallWall = new THREE.MeshStandardMaterial({ color: 0x1b1511, roughness: 0.8 });

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_HALF_WIDTH * 2, hallLength + 0.3),
      new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.16, metalness: 0.6 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.002, hallCentre - 0.15);
    scene.add(floor);

    // Velvet runner with gold edging, continuing a little into the boutique.
    const runnerLength = hallLength + 2.4;
    const runnerCentre = hallCentre - 1.2;
    const carpet = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, runnerLength),
      new THREE.MeshStandardMaterial({ color: 0x4a1715, roughness: 0.95 })
    );
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.006, runnerCentre);
    scene.add(carpet);
    [-0.68, 0.68].forEach((x) => {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.035, runnerLength), GOLD);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(x, 0.008, runnerCentre);
      scene.add(edge);
    });

    [-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, HALL_HEIGHT, hallLength), hallWall);
      wall.position.set(side * (HALL_HALF_WIDTH + 0.05), HALL_HEIGHT / 2, hallCentre);
      scene.add(wall);
      [0.12, HALL_HEIGHT - 0.2].forEach((y) => {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, hallLength), GOLD_GLOW);
        trim.position.set(side * HALL_HALF_WIDTH, y, hallCentre);
        scene.add(trim);
      });
      [10.4, 12.4, 14.4].forEach((z) => {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.04, HALL_HEIGHT - 0.4, 0.05), GOLD);
        pilaster.position.set(side * (HALL_HALF_WIDTH - 0.02), HALL_HEIGHT / 2, z + 1);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.16), GOLD);
        plate.position.set(side * (HALL_HALF_WIDTH - 0.02), 2.35, z);
        const flame = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.045, 0.16, 4, 12),
          new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc878, emissiveIntensity: 3.2 })
        );
        flame.position.set(side * (HALL_HALF_WIDTH - 0.1), 2.42, z);
        scene.add(pilaster, plate, flame);
      });
    });

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_HALF_WIDTH * 2, hallLength),
      new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: 0.9 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, HALL_HEIGHT, hallCentre);
    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(HALL_HALF_WIDTH * 2, HALL_HEIGHT), hallWall);
    endWall.rotation.y = Math.PI;
    endWall.position.set(0, HALL_HEIGHT / 2, HALL_END);
    scene.add(ceiling, endWall);

    [10.6, 13.8].forEach((z) => {
      const light = new THREE.PointLight(0xffc98a, 7, 7, 1.6);
      light.position.set(0, HALL_HEIGHT - 0.5, z);
      scene.add(light);
    });
    const gateSpot = new THREE.SpotLight(0xfff0d4, 11, 9, 0.62, 0.7, 1.4);
    gateSpot.position.set(0, HALL_HEIGHT - 0.1, GATE_Z + 3.2);
    gateSpot.target.position.set(0, 1.9, GATE_Z);
    scene.add(gateSpot, gateSpot.target);

    // Gilded frame, name plate and the wall above the doorway.
    const frame = new THREE.Group();
    frame.position.z = GATE_Z;
    [-1, 1].forEach((side) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, HALL_HEIGHT, 0.4), GOLD);
      pillar.position.set(side * (DOOR_WIDTH + 0.17), HALL_HEIGHT / 2, 0);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.5), GOLD);
      plinth.position.set(side * (DOOR_WIDTH + 0.17), 0.07, 0);
      frame.add(pillar, plinth);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(DOOR_WIDTH * 2 + 0.58, 0.32, 0.4), GOLD);
    lintel.position.y = DOOR_HEIGHT + 0.16;
    frame.add(lintel);
    const signMaterial = new THREE.MeshBasicMaterial({ map: signTexture(this.brand), color: 0xdddddd });
    [1, -1].forEach((face) => {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.38), signMaterial);
      sign.position.set(0, DOOR_HEIGHT + 0.16, face * 0.205);
      if (face < 0) sign.rotation.y = Math.PI;
      frame.add(sign);
    });
    const aboveMaterial = this.wallMaterial.clone();
    aboveMaterial.side = THREE.FrontSide;
    const above = new THREE.Mesh(new THREE.BoxGeometry(DOOR_WIDTH * 2 + 0.7, ROOM_HEIGHT - HALL_HEIGHT, 0.12), aboveMaterial);
    above.position.y = HALL_HEIGHT + (ROOM_HEIGHT - HALL_HEIGHT) / 2;
    frame.add(above);
    scene.add(frame);

    // Smoked-glass double doors with gold Art Deco inlays; they swing inward.
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x0d0b0a,
      metalness: 0.25,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    });
    const half = DOOR_WIDTH / 2;
    this.doors = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * DOOR_WIDTH, 0, GATE_Z);
      const leaf = new THREE.Group();
      leaf.position.x = -side * half;
      pivot.add(leaf);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(DOOR_WIDTH - 0.02, DOOR_HEIGHT - 0.04, 0.07), glass);
      panel.position.y = DOOR_HEIGHT / 2;
      leaf.add(panel);
      const bar = (w, h, x, y) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), GOLD);
        mesh.position.set(x, y, 0);
        leaf.add(mesh);
      };
      bar(DOOR_WIDTH, 0.07, 0, DOOR_HEIGHT - 0.04);
      bar(DOOR_WIDTH, 0.1, 0, 0.05);
      bar(0.06, DOOR_HEIGHT, -half + 0.03, DOOR_HEIGHT / 2);
      bar(0.06, DOOR_HEIGHT, half - 0.03, DOOR_HEIGHT / 2);
      bar(DOOR_WIDTH - 0.3, 0.025, 0, 1.0);
      bar(DOOR_WIDTH - 0.3, 0.025, 0, 3.0);
      bar(0.025, 2.0, 0, 2.0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 10, 64), GOLD);
      ring.position.y = 2.0;
      leaf.add(ring);
      [0.07, -0.07].forEach((z) => {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 12), GOLD);
        handle.position.set(-side * (half - 0.16), 1.55, z);
        leaf.add(handle);
      });
      scene.add(pivot);
      return { pivot, side };
    });
  }

  buildAvatar() {
    this.avatar = createAvatar();
    this.avatar.group.position.copy(AVATAR_START);
    this.avatar.group.rotation.y = this.heading;
    this.scene.add(this.avatar.group);

    // Pulsing ring on the floor where the shopper is heading.
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.22, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf3d18e,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = 0.012;
    marker.visible = false;
    this.marker = marker;
    this.scene.add(marker);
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
      this.obstacles.push({ x, z, r: 0.85 });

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

  /**
   * Opens the doors the way the shopper chose. "push" swings them into the
   * boutique; "pull" swings them toward the shopper, who first steps back.
   */
  openDoor(kind) {
    this.doorKind = kind === 'pull' ? 'pull' : 'push';
    this.doorGoal = 1;
    this.mode = 'explore';
    if (this.doorKind === 'pull') {
      const p = this.avatar.group.position;
      this.walkTarget = new THREE.Vector3(p.x, 0, GATE_Z + 1.95);
      this.lockHeading = Math.PI;
      this.doorDelay = 0.45;
    } else {
      this.doorDelay = 0;
    }
    if (this.reducedMotion) this.doorOpen = 1;
  }

  /** Back to free roaming with the camera behind the shopper. */
  overview() {
    this.mode = 'explore';
    this.focusIndex = -1;
    this.faceHeading = null;
  }

  /** Places the camera behind the shopper, looking further into the room. */
  followGoal(dt) {
    const p = this.avatar.group.position;
    const dir = tmpV;
    if (p.z > ROOM_RADIUS - 2 && Math.abs(p.x) < 2.5) dir.set(0, 0, -1);
    else dir.set(p.x, 0, p.z - (ROOM_RADIUS + 0.5)).normalize();
    if (this.orbit) dir.applyAxisAngle(UP, this.orbit);
    this.followDir.lerp(dir, 1 - Math.exp(-dt * 2.2)).normalize();

    const d = this.followDir;
    const back = this.wide ? 3.7 : 4.5;
    const height = this.wide ? 2.25 : 2.7;
    const position = tmpV2.set(p.x - d.x * back, height, p.z - d.z * back);
    const inHall = Math.abs(position.x) < HALL_HALF_WIDTH - 0.3 && position.z > GATE_Z - 0.5;
    const radius = Math.hypot(position.x, position.z);
    if (!inHall && radius > ROOM_RADIUS - 0.5) position.multiplyScalar((ROOM_RADIUS - 0.5) / radius).setY(height);
    position.z = Math.min(position.z, HALL_END - 0.3);
    this.goalPos.copy(position);
    this.goalLook.set(p.x + d.x * 2.4, 1.0, p.z + d.z * 2.4);
  }

  setWalkTarget(x, z, maxRadius = WALK_RADIUS) {
    this.lockHeading = null;
    const target = new THREE.Vector3(x, 0, z);
    // In the hall: stay between its walls, and short of the doors while closed.
    if (!this.inside && (this.doorGoal === 0 || z > GATE_Z - 0.3)) {
      target.x = THREE.MathUtils.clamp(x, -1.3, 1.3);
      target.z = THREE.MathUtils.clamp(z, this.doorGoal === 0 ? GATE_Z + 0.9 : GATE_Z - 0.3, HALL_END - 0.8);
      this.walkTarget = target;
      if (!this.moved) {
        this.moved = true;
        this.onFirstMove();
      }
      return;
    }
    const radius = Math.hypot(x, z);
    if (radius > maxRadius) target.multiplyScalar(maxRadius / radius);
    this.obstacles.forEach((o) => {
      let dx = target.x - o.x;
      let dz = target.z - o.z;
      let d = Math.hypot(dx, dz);
      if (d >= o.r + 0.05) return;
      if (d < 1e-3) {
        dx = 0;
        dz = 1;
        d = 1;
      }
      target.x = o.x + (dx / d) * (o.r + 0.05);
      target.z = o.z + (dz / d) * (o.r + 0.05);
    });
    this.walkTarget = target;
  }

  updateAvatar(dt) {
    const p = this.avatar.group.position;
    let target = this.walkTarget;
    // From the hall, head for the doorway first, then on to the real target.
    if (target && !this.inside && target.z < GATE_Z - 0.3) {
      target = Math.abs(p.x) > 0.5 && p.z > GATE_Z + 0.4 ? tmpV3.set(0, 0, GATE_Z + 0.2) : tmpV3.set(0, 0, GATE_Z - 1.0);
      if (p.z < GATE_Z + 0.5) target.x = THREE.MathUtils.clamp(this.walkTarget.x, -0.6, 0.6);
    }
    if (target) {
      let dx = target.x - p.x;
      let dz = target.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        if (target === this.walkTarget) this.walkTarget = null;
      } else {
        dx /= dist;
        dz /= dist;
        // Steer around anything standing on the straight path ahead.
        if (this.inside) {
          this.obstacles.forEach((o) => {
            const cx = o.x - p.x;
            const cz = o.z - p.z;
            const along = cx * dx + cz * dz;
            if (along <= 0 || along > Math.min(dist, 1.6)) return;
            let px = cx - dx * along;
            let pz = cz - dz * along;
            const off = Math.hypot(px, pz);
            const clear = o.r + 0.25;
            if (off >= clear) return;
            if (off < 1e-3) {
              px = -dz;
              pz = dx;
            }
            const push = ((clear - off) / clear) * 1.6;
            const len = Math.hypot(px, pz);
            dx -= (px / len) * push;
            dz -= (pz / len) * push;
            const n = Math.hypot(dx, dz);
            dx /= n;
            dz /= n;
          });
        }
        const desired = Math.min(MAX_SPEED, dist * 2.8 + 0.2);
        this.speed += (desired - this.speed) * (1 - Math.exp(-dt * 5));
        const step = Math.min(this.speed * dt, dist);
        p.x += dx * step;
        p.z += dz * step;
        const facing = this.lockHeading !== null ? this.lockHeading : Math.atan2(dx, dz);
        this.heading = dampAngle(this.heading, facing, dt * 9);
      }
    }
    if (!this.walkTarget) {
      this.speed *= Math.exp(-dt * 9);
      const facing = this.lockHeading !== null ? this.lockHeading : this.faceHeading;
      if (facing !== null) this.heading = dampAngle(this.heading, facing, dt * 6);
    }

    if (!this.inside && p.z < GATE_Z - 0.6) this.inside = true;
    if (!this.inside) {
      p.x = THREE.MathUtils.clamp(p.x, -1.4, 1.4);
      p.z = Math.min(p.z, HALL_END - 0.6);
      if (this.doorOpen < 0.6) p.z = Math.max(p.z, GATE_Z + 0.7);
      else if (p.z < GATE_Z + 0.4) p.x = THREE.MathUtils.clamp(p.x, -1.0, 1.0);
    } else {
      this.obstacles.forEach((o) => {
        const dx = p.x - o.x;
        const dz = p.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d < o.r && d > 1e-4) {
          p.x = o.x + (dx / d) * o.r;
          p.z = o.z + (dz / d) * o.r;
        }
      });
      const radius = Math.hypot(p.x, p.z);
      if (radius > WALK_RADIUS) {
        p.x *= WALK_RADIUS / radius;
        p.z *= WALK_RADIUS / radius;
      }
    }

    this.avatar.group.rotation.y = this.heading;
    this.avatar.update(dt, this.speed);
  }

  updateGate(dt) {
    if (this.doorGoal > 0 && this.doorDelay > 0) {
      this.doorDelay -= dt;
    } else {
      const k = this.reducedMotion ? 1 : dt / 1.7;
      this.doorOpen = Math.min(this.doorGoal, this.doorOpen + k);
    }
    const angle = easeInOut(this.doorOpen) * (this.doorKind === 'pull' ? 1.55 : 1.72);
    const sign = this.doorKind === 'pull' ? 1 : -1;
    this.doors.forEach(({ pivot, side }) => {
      pivot.rotation.y = sign * side * angle;
    });

    // Reaching the closed doors stops the shopper and asks push or pull.
    const p = this.avatar.group.position;
    if (this.mode === 'hall' && p.z < GATE_Z + 2.1) {
      this.mode = 'door';
      // Take the last steps up to the doors, then face them.
      this.walkTarget = new THREE.Vector3(THREE.MathUtils.clamp(p.x, -0.5, 0.5), 0, GATE_Z + 1.15);
      this.lockHeading = null;
      this.faceHeading = Math.PI;
      this.onDoor();
    }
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

    // The shopper walks up beside the pedestal and turns to admire the bottle.
    const stand = pedestal.position.clone().addScaledVector(right, -1.0).addScaledVector(toCentre, 0.35);
    this.setWalkTarget(stand.x, stand.z);
    this.faceHeading = Math.atan2(pedestal.position.x - stand.x, pedestal.position.z - stand.z);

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
    const ease = this.mode === 'focus' ? 2.6 : 3.2;
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * ease);
    this.camPos.lerp(this.goalPos, k);
    this.camLook.lerp(this.goalLook, k);

    const back = 1 - Math.exp(-dt * 4);
    this.yaw += (0 - this.yaw) * back;
    this.pitch += (0 - this.pitch) * back;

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

    const interactive = () => this.mode === 'hall' || this.mode === 'explore' || this.mode === 'focus';
    const walking = () => this.mode === 'hall' || this.mode === 'explore';

    canvas.addEventListener('pointerdown', (event) => {
      if (!interactive()) return;
      this.dragging = true;
      moved = 0;
      startX = lastX = event.clientX;
      startY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!interactive()) return;
      if (this.dragging) {
        const dx = event.clientX - lastX;
        lastX = event.clientX;
        moved = Math.max(moved, Math.hypot(event.clientX - startX, event.clientY - startY));
        if (moved < 6) return;
        if (this.mode === 'focus') {
          this.spinVelocity = dx * 0.012;
          this.spin += dx * 0.012;
        } else {
          // Dragging swings the camera around the shopper.
          this.orbit -= dx * 0.006;
        }
        return;
      }
      this.updateHover(event);
      // On desktop the shopper follows the cursor across the floor.
      if (walking() && event.pointerType === 'mouse') this.walkToPointer(event);
    });

    const end = (event) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (moved < 6) {
        const index = this.inside ? this.pick(event) : -1;
        if (index >= 0) this.onPick(index);
        else if (walking()) this.walkToPointer(event);
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', () => {
      this.dragging = false;
    });
    canvas.addEventListener('pointerleave', () => this.setHover(-1));
  }

  aim(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  pick(event) {
    this.aim(event);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    return hit ? hit.object.userData.index : -1;
  }

  walkToPointer(event) {
    // Over a product: step up in front of it instead of onto the floor
    // under (or behind) the pedestal.
    const index = this.inside ? this.pick(event) : -1;
    if (index >= 0) {
      this.browse(index);
      return;
    }
    this.aim(event);
    let hit = this.raycaster.ray.intersectPlane(FLOOR, tmpV3);
    // In the hall, pointing up at the doors (no floor under the cursor) still
    // means "walk to the doors".
    if (!hit && this.mode === 'hall' && this.raycaster.ray.direction.z < 0) hit = tmpV3.set(0, 0, GATE_Z);
    if (!hit) return;
    this.faceHeading = null;
    this.setWalkTarget(hit.x, hit.z, POINTER_RADIUS);
  }

  /** Walks to a spot facing the pedestal, on the room side of it. */
  browse(index) {
    const pedestal = this.pedestals[index];
    const toCentre = tmpV2.copy(pedestal.position).setY(0).normalize().negate();
    const stand = pedestal.position.clone().addScaledVector(toCentre, BROWSE_DISTANCE);
    // Stand a little to the camera's right so the bottle stays in view.
    const d = this.followDir;
    stand.x += -d.z * 0.45;
    stand.z += d.x * 0.45;
    this.setWalkTarget(stand.x, stand.z);
    this.faceHeading = Math.atan2(pedestal.position.x - stand.x, pedestal.position.z - stand.z);
  }

  updateHover(event) {
    if (event.pointerType === 'touch') return;
    this.setHover(this.inside ? this.pick(event) : -1);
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
    this.updateGate(dt);
    this.updateAvatar(dt);
    if (this.mode !== 'focus') this.followGoal(dt);
    this.applyCamera(dt);

    const showMarker = (this.mode === 'explore' || this.mode === 'hall') && this.walkTarget;
    this.marker.visible = Boolean(showMarker);
    if (showMarker) {
      this.marker.position.set(this.walkTarget.x, 0.012, this.walkTarget.z);
      this.marker.scale.setScalar(1 + Math.sin(time * 6) * 0.12);
    }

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
