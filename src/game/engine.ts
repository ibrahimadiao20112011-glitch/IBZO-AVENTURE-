import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAMPFIRE_POSITIONS,
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_RADIUS_X,
  LAKE_RADIUS_Z,
  PLAY_RADIUS,
  VILLAGE_HOUSES,
  WATER_LEVEL,
  getTerrainHeight,
} from './noise';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import {
  buildAnimalModel,
  buildGuardModel,
  buildHorseModel,
  buildPlayerModel,
  buildWitchModel,
  createContactShadow,
  type AnimatedRig,
} from './models';
import { buildWorld, type WorldRefs } from './world';
import { SoundEngine } from './audio';
import {
  HORSE_COAT_LABELS,
  type AnimalSpecies,
  type CameraMode,
  type GamePhase,
  type HorseCoat,
  type HudSnapshot,
  type MinimapEntity,
  type WeaponType,
} from './types';

// Pre-allocated scratch helpers (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _cTmp1 = new THREE.Color();
const _cTmp2 = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();

interface HorseEntity {
  id: number;
  coat: HorseCoat;
  rig: AnimatedRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  targetX: number;
  targetZ: number;
  wanderTimer: number;
  tamed: boolean;
  mounted: boolean;
  gallopPhase: number;
  catchProgress: number; // 0..1
  spookTimer: number;
}

interface AnimalEntity {
  id: number;
  species: AnimalSpecies;
  rig: AnimatedRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  wanderTimer: number;
  phase: number;
  hp: number;
  maxHp: number;
  isPredator: boolean;
  isAlly: boolean;
  isFlying: boolean;
  isFish: boolean;
  attackCooldown: number;
  alive: boolean;
  respawnTimer: number;
  orbitAngle: number;
  orbitRadius: number;
  altitude: number;
}

interface WitchEntity {
  id: number;
  isBoss: boolean;
  rig: AnimatedRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  orbitAngle: number;
  orbitDist: number;
  hoverHeight: number;
  fireCooldown: number;
  bobPhase: number;
  flashTimer: number;
  alive: boolean;
}

interface GuardEntity {
  rig: AnimatedRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  patrolAngle: number;
  attackCooldown: number;
  walkPhase: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromPlayer: boolean;
  kind: 'arrow' | 'fire' | 'hex';
  life: number;
  damage: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class MountainWarEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextures;
  private world!: WorldRefs;
  private sound = new SoundEngine();
  private isSoftwareGl = false;

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private fog!: THREE.FogExp2;

  // Game state
  private phase: GamePhase = 'title';
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitTimer = 0;
  private disposed = false;

  // Player state
  private playerRig!: AnimatedRig;
  private playerX = 32;
  private playerY = 6.5;
  private playerZ = -8;
  private playerVY = 0;
  private playerYaw = -2.2;
  private onGround = true;
  private walkPhase = 0;
  private health = 100;
  private maxHealth = 100;
  private stamina = 100;
  private maxStamina = 100;
  private score = 0;
  private activeWeapon: WeaponType = 'sword';
  private attackTimer = 0;
  private attackCooldown = 0;
  private mountedHorse: HorseEntity | null = null;
  private hoofTimer = 0;
  private swordSlashArc!: THREE.Mesh;
  private lassoLine!: THREE.Line;
  private lassoGeo!: THREE.BufferGeometry;
  private catchingHorse: HorseEntity | null = null;
  private damageFlash = 0;

  // Camera control
  private cameraMode: CameraMode = 'third';
  private camYaw = -2.25;
  private camPitch = 0.28;
  private camDist = 11.5;
  private camPosCurrent = new THREE.Vector3(58, 22, 34);
  private camLookCurrent = new THREE.Vector3(10, 6, -4);
  private isDragging = false;
  private pointerMoved = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Day/Night & Wave state
  private timeOfDay = 0.22; // Crisp bright alpine morning!
  private day = 1;
  private isNight = false;
  private witchesDefeated = 0;
  private banner: HudSnapshot['banner'] = null;
  private bannerTimer = 0;

  // Entities
  private horses: HorseEntity[] = [];
  private animals: AnimalEntity[] = [];
  private witches: WitchEntity[] = [];
  private guards: GuardEntity[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private arrowGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.35, 5);
  private hexGeo = new THREE.SphereGeometry(0.32, 8, 8);
  private fireGeo = new THREE.SphereGeometry(0.28, 8, 8);

  // Input
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.arrowGeo.rotateX(Math.PI / 2);
    this.initRenderer();
    this.initScene();
    this.spawnAllEntities();
    this.bindEvents();

    this.lastTime = performance.now();
    this.emitHud();
    this.startLoop();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initRenderer() {
    this.isSoftwareGl = this.detectSoftwareGl();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  private initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bc0dd);
    this.fog = new THREE.FogExp2(0x9bc0dd, 0.0044);
    this.scene.fog = this.fog;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.3, 420);

    // Mandatory studio environment reflection map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced 3-point alpine lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xaad2f5, 0x4b5c36, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.keyLight.position.set(60, 80, 45);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 10;
      this.keyLight.shadow.camera.far = 210;
      const d = 58;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x92b8e8, 0.55);
    this.rimLight.position.set(-55, 32, -65);
    this.scene.add(this.rimLight);

    // Procedural PBR textures & World
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildWorld(this.textures, this.isSoftwareGl);
    this.scene.add(this.world.group);

    // Player warrior
    this.playerRig = buildPlayerModel();
    this.playerRig.group.add(createContactShadow(this.textures, 0.95));
    this.playerY = getTerrainHeight(this.playerX, this.playerZ);
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.scene.add(this.playerRig.group);

    // Sword slash arc VFX
    const arcGeo = new THREE.RingGeometry(1.1, 2.85, 22, 1, -Math.PI * 0.45, Math.PI * 0.9);
    arcGeo.rotateX(-Math.PI / 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xffefc2,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.swordSlashArc = new THREE.Mesh(arcGeo, arcMat);
    this.scene.add(this.swordSlashArc);

    // Lasso rope visual for catching wild horses
    const lassoPts = new Float32Array(2 * 3);
    this.lassoGeo = new THREE.BufferGeometry();
    this.lassoGeo.setAttribute('position', new THREE.BufferAttribute(lassoPts, 3));
    const lassoMat = new THREE.LineBasicMaterial({ color: 0xe6c17a, linewidth: 2 });
    this.lassoLine = new THREE.Line(this.lassoGeo, lassoMat);
    this.lassoLine.visible = false;
    this.scene.add(this.lassoLine);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private findSafeLandPos(cx: number, cz: number, minR: number, maxR: number): { x: number; z: number; y: number } {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = minR + Math.random() * (maxR - minR);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y > WATER_LEVEL + 0.85 && y < 22) {
        return { x, z, y };
      }
    }
    return { x: cx, z: cz, y: Math.max(WATER_LEVEL + 1.2, getTerrainHeight(cx, cz)) };
  }

  private spawnAllEntities() {
    // 1. WILD HORSES (10 ownerless free-roaming horses in herds!)
    const coats: HorseCoat[] = ['bai', 'alezan', 'noir', 'gris'];
    const herdSpots = [
      { cx: 14, cz: -14, count: 3 }, // Right near village & player so easy to see immediately!
      { cx: -32, cz: 32, count: 3 }, // South-west lakeside shore
      { cx: -48, cz: -28, count: 2 }, // Western mountain meadow
      { cx: 28, cz: 42, count: 2 }, // South-east hills
    ];
    let hId = 1;
    for (const spot of herdSpots) {
      for (let i = 0; i < spot.count; i++) {
        const p = this.findSafeLandPos(spot.cx, spot.cz, 2, 13);
        const coat = coats[(hId + i) % coats.length];
        const rig = buildHorseModel(coat);
        rig.group.add(createContactShadow(this.textures, 1.45));
        rig.group.position.set(p.x, p.y, p.z);
        this.scene.add(rig.group);
        this.horses.push({
          id: hId++,
          coat,
          rig,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: Math.random() * Math.PI * 2,
          speed: 0,
          targetX: p.x,
          targetZ: p.z,
          wanderTimer: 1 + Math.random() * 3,
          tamed: false,
          mounted: false,
          gallopPhase: Math.random() * 6,
          catchProgress: 0,
          spookTimer: 0,
        });
      }
    }

    // 2. ALLIED VILLAGE GUARDS (3)
    const guardSpots = [
      { x: 28, z: -15 },
      { x: 43, z: -11 },
      { x: 23, z: -26 },
    ];
    for (const gs of guardSpots) {
      const rig = buildGuardModel();
      rig.group.add(createContactShadow(this.textures, 0.95));
      const gy = getTerrainHeight(gs.x, gs.z);
      rig.group.position.set(gs.x, gy, gs.z);
      this.scene.add(rig.group);
      this.guards.push({
        rig,
        x: gs.x,
        y: gy,
        z: gs.z,
        yaw: 0,
        homeX: gs.x,
        homeZ: gs.z,
        patrolAngle: Math.random() * Math.PI * 2,
        attackCooldown: 0,
        walkPhase: Math.random() * 6,
      });
    }

    // 3. COMPLETE LIVING ECOSYSTEM (All 15 Species!)
    const spawns: Array<{
      species: AnimalSpecies;
      count: number;
      cx: number;
      cz: number;
      rMin: number;
      rMax: number;
      hp: number;
      predator?: boolean;
      ally?: boolean;
      flying?: boolean;
      fish?: boolean;
    }> = [
      { species: 'mouton', count: 8, cx: 36, cz: -14, rMin: 5, rMax: 22, hp: 35 },
      { species: 'vache', count: 4, cx: 48, cz: -24, rMin: 4, rMax: 16, hp: 55 },
      { species: 'chien', count: 4, cx: 33, cz: -12, rMin: 3, rMax: 14, hp: 85, ally: true },
      { species: 'rat', count: 8, cx: 38, cz: -20, rMin: 4, rMax: 24, hp: 14 },
      { species: 'lion', count: 4, cx: -6, cz: -46, rMin: 12, rMax: 34, hp: 95, predator: true },
      { species: 'loup', count: 4, cx: -52, cz: 10, rMin: 10, rMax: 28, hp: 55, predator: true },
      { species: 'ours', count: 3, cx: 52, cz: 36, rMin: 8, rMax: 26, hp: 120, predator: true },
      { species: 'sanglier', count: 3, cx: -32, cz: -38, rMin: 6, rMax: 22, hp: 45, predator: true },
      { species: 'cerf', count: 5, cx: 14, cz: 32, rMin: 6, rMax: 26, hp: 40 },
      { species: 'renard', count: 4, cx: 8, cz: -24, rMin: 6, rMax: 26, hp: 28 },
      { species: 'lapin', count: 6, cx: 24, cz: -4, rMin: 4, rMax: 22, hp: 12 },
      { species: 'chevre', count: 5, cx: -34, cz: -50, rMin: 8, rMax: 28, hp: 32 },
      { species: 'aigle', count: 3, cx: 0, cz: 0, rMin: 20, rMax: 65, hp: 30, flying: true },
      { species: 'oiseau', count: 7, cx: 10, cz: 0, rMin: 14, rMax: 52, hp: 10, flying: true },
      { species: 'poisson', count: 9, cx: LAKE_CENTER_X, cz: LAKE_CENTER_Z, rMin: 4, rMax: 22, hp: 10, fish: true },
    ];

    let aId = 1;
    for (const sp of spawns) {
      for (let i = 0; i < sp.count; i++) {
        const rig = buildAnimalModel(sp.species);
        let x = sp.cx;
        let y = 6;
        let z = sp.cz;
        let orbitRadius = sp.rMin + Math.random() * (sp.rMax - sp.rMin);
        let orbitAngle = Math.random() * Math.PI * 2;
        let altitude = sp.species === 'aigle' ? 30 + Math.random() * 14 : 15 + Math.random() * 10;

        if (sp.flying) {
          x = sp.cx + Math.cos(orbitAngle) * orbitRadius;
          z = sp.cz + Math.sin(orbitAngle) * orbitRadius;
          y = altitude;
        } else if (sp.fish) {
          x = LAKE_CENTER_X + Math.cos(orbitAngle) * (6 + Math.random() * (LAKE_RADIUS_X * 0.55));
          z = LAKE_CENTER_Z + Math.sin(orbitAngle) * (6 + Math.random() * (LAKE_RADIUS_Z * 0.55));
          y = WATER_LEVEL - 0.55 - Math.random() * 0.9;
        } else {
          const p = this.findSafeLandPos(sp.cx, sp.cz, sp.rMin, sp.rMax);
          x = p.x;
          z = p.z;
          y = p.y;
          const shadowR =
            sp.species === 'lion' || sp.species === 'ours' || sp.species === 'vache'
              ? 1.25
              : sp.species === 'rat' || sp.species === 'lapin'
                ? 0.42
                : 0.78;
          rig.group.add(createContactShadow(this.textures, shadowR));
        }

        rig.group.position.set(x, y, z);
        this.scene.add(rig.group);

        this.animals.push({
          id: aId++,
          species: sp.species,
          rig,
          x,
          y,
          z,
          yaw: Math.random() * Math.PI * 2,
          vx: 0,
          vz: 0,
          homeX: x,
          homeZ: z,
          targetX: x,
          targetZ: z,
          wanderTimer: 0.8 + Math.random() * 3.5,
          phase: Math.random() * Math.PI * 2,
          hp: sp.hp,
          maxHp: sp.hp,
          isPredator: !!sp.predator,
          isAlly: !!sp.ally,
          isFlying: !!sp.flying,
          isFish: !!sp.fish,
          attackCooldown: 0,
          alive: true,
          respawnTimer: 0,
          orbitAngle,
          orbitRadius,
          altitude,
        });
      }
    }
  }

  // Spawn a wave of witches flying in from the mountain peaks!
  private spawnWitchWave() {
    this.clearWitches();
    const baseCount = 5 + this.day * 2;
    const bossCount = this.day >= 2 ? 1 : 0;
    const total = Math.min(12, baseCount) + bossCount;
    let wId = 1;
    for (let i = 0; i < total; i++) {
      const isBoss = i >= total - bossCount && bossCount > 0;
      const rig = buildWitchModel(isBoss);
      const ang = (i / total) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 56 + Math.random() * 28;
      const x = this.playerX + Math.cos(ang) * dist;
      const z = this.playerZ + Math.sin(ang) * dist;
      const hoverHeight = isBoss ? 8.5 : 5.5 + Math.random() * 3.5;
      const y = getTerrainHeight(x, z) + hoverHeight;
      rig.group.position.set(x, y, z);
      this.scene.add(rig.group);

      this.witches.push({
        id: wId++,
        isBoss,
        rig,
        x,
        y,
        z,
        yaw: ang + Math.PI,
        hp: isBoss ? 180 + this.day * 30 : 52 + this.day * 8,
        maxHp: isBoss ? 180 + this.day * 30 : 52 + this.day * 8,
        orbitAngle: ang,
        orbitDist: isBoss ? 22 : 14 + Math.random() * 10,
        hoverHeight,
        fireCooldown: 1.5 + Math.random() * 2.5,
        bobPhase: Math.random() * Math.PI * 2,
        flashTimer: 0,
        alive: true,
      });
    }
    this.sound.playNightHorn();
    this.showBanner(
      `Nuit ${this.day} — Attaque des Sorcières`,
      `${total} sorcières descendent des sommets. Défendez la vallée !`,
      'night',
      4.5,
    );
  }

  private clearWitches() {
    for (const w of this.witches) {
      this.scene.remove(w.rig.group);
    }
    this.witches = [];
  }

  private showBanner(title: string, subtitle: string, tone: NonNullable<HudSnapshot['banner']>['tone'], duration = 3.5) {
    this.banner = { title, subtitle, tone };
    this.bannerTimer = duration;
  }

  // Public Controls called from React HUD
  public startGame() {
    this.sound.unlock();
    this.phase = 'playing';
    this.camYaw = this.playerYaw + Math.PI;
    this.showBanner(
      'Bienvenue dans la Vallée des Cimes',
      'Approchez un cheval sauvage (E) pour l’attraper · Les sorcières attaquent la nuit (N)',
      'dawn',
      4.5,
    );
    this.emitHud();
  }

  public restartGame() {
    this.sound.unlock();
    this.clearWitches();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    if (this.mountedHorse) {
      this.mountedHorse.mounted = false;
      this.mountedHorse = null;
    }
    this.catchingHorse = null;
    this.lassoLine.visible = false;

    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.score = 0;
    this.day = 1;
    this.timeOfDay = 0.22;
    this.isNight = false;
    this.witchesDefeated = 0;
    this.playerX = 32;
    this.playerZ = -8;
    this.playerY = getTerrainHeight(this.playerX, this.playerZ);
    this.playerVY = 0;
    this.playerYaw = -2.2;
    this.phase = 'playing';
    this.showBanner('Nouvelle Bataille', 'Défendez le village et domptez les chevaux libres.', 'dawn', 3.5);
    this.emitHud();
  }

  public setWeapon(w: WeaponType) {
    this.activeWeapon = w;
    this.playerRig.swordMesh!.visible = w === 'sword';
    this.playerRig.bowMesh!.visible = w === 'bow';
    this.playerRig.spearMesh!.visible = w === 'spear';
    this.emitHud();
  }

  public toggleDayNight() {
    this.sound.unlock();
    if (!this.isNight) {
      this.timeOfDay = 0.62;
      this.isNight = true;
      this.spawnWitchWave();
    } else {
      this.timeOfDay = 0.16;
      this.isNight = false;
      this.clearWitches();
      this.day += 1;
      this.health = Math.min(this.maxHealth, this.health + 25);
      this.showBanner(`Aube du Jour ${this.day}`, 'Les sorcières se replient vers les cimes.', 'dawn', 3.5);
    }
    this.emitHud();
  }

  public cycleCamera() {
    const order: CameraMode[] = ['third', 'close', 'overhead'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.emitHud();
  }

  public toggleMute() {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public rallyDogs() {
    this.sound.unlock();
    this.sound.playDogBark();
    let count = 0;
    for (const a of this.animals) {
      if (a.species === 'chien' && a.alive) {
        count++;
        const ang = (count / 4) * Math.PI * 2;
        a.targetX = this.playerX + Math.cos(ang) * 3.5;
        a.targetZ = this.playerZ + Math.sin(ang) * 3.5;
      }
    }
    this.showBanner('Meute ralliée', `${count} chiens fidèles vous escortent.`, 'tame', 2.2);
    this.emitHud();
  }

  public triggerInteract() {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (this.mountedHorse) {
      this.dismountHorse();
      return;
    }
    const nearest = this.findNearestHorse(7.8);
    if (!nearest) return;
    if (nearest.tamed) {
      this.mountHorse(nearest);
    } else {
      this.startOrAdvanceCatch(nearest, 0.35);
    }
  }

  public triggerAttack() {
    if (this.phase !== 'playing' || this.attackCooldown > 0) return;
    this.sound.unlock();

    if (this.activeWeapon === 'sword') {
      this.attackTimer = 0.28;
      this.attackCooldown = 0.36;
      this.sound.playSwordSlash();
      this.performMeleeHit(4.8, 34);
    } else if (this.activeWeapon === 'bow') {
      this.attackCooldown = 0.34;
      this.sound.playBowShot();
      this.firePlayerProjectile('arrow', 46, 30);
    } else {
      this.attackCooldown = 0.55;
      this.sound.playWitchSpell();
      this.firePlayerProjectile('fire', 34, 48);
    }
  }

  public setTouchMove(x: number, y: number) {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  public triggerJump() {
    if (this.phase !== 'playing') return;
    if (this.onGround) {
      this.playerVY = this.mountedHorse ? 10.6 : 8.6;
      this.onGround = false;
    }
  }

  private dismountHorse() {
    if (!this.mountedHorse) return;
    const h = this.mountedHorse;
    h.mounted = false;
    h.y = getTerrainHeight(h.x, h.z);
    h.rig.group.position.set(h.x, h.y, h.z);
    this.playerX = h.x + Math.cos(h.yaw) * 1.9;
    this.playerZ = h.z - Math.sin(h.yaw) * 1.9;
    this.playerY = getTerrainHeight(this.playerX, this.playerZ);
    this.scene.add(this.playerRig.group);
    this.mountedHorse = null;
    this.emitHud();
  }

  private mountHorse(h: HorseEntity) {
    h.mounted = true;
    h.tamed = true;
    if (h.rig.saddleGroup) h.rig.saddleGroup.visible = true;
    this.mountedHorse = h;
    this.catchingHorse = null;
    this.lassoLine.visible = false;
    this.playerX = h.x;
    this.playerY = h.y;
    this.playerZ = h.z;
    this.playerYaw = h.yaw;
    this.emitHud();
  }

  private startOrAdvanceCatch(h: HorseEntity, boost: number) {
    if (this.catchingHorse !== h) {
      this.sound.playLasso();
      this.catchingHorse = h;
    }
    h.catchProgress = Math.min(1, h.catchProgress + boost);
    if (h.catchProgress >= 1) {
      h.tamed = true;
      h.catchProgress = 1;
      if (h.rig.saddleGroup) h.rig.saddleGroup.visible = true;
      this.score += 150;
      this.sound.playHorseTamed();
      this.spawnParticles(h.x, h.y + 1.8, h.z, 0xf2c94c, 16);
      this.showBanner(
        `Cheval ${HORSE_COAT_LABELS[h.coat]} attrapé !`,
        'Galop rapide débloqué · F pour descendre · E pour remonter',
        'tame',
        3.4,
      );
      this.mountHorse(h);
    }
  }

  private findNearestHorse(maxDist: number): HorseEntity | null {
    let best: HorseEntity | null = null;
    let bestD = maxDist;
    for (const h of this.horses) {
      if (h.mounted) continue;
      const d = Math.hypot(h.x - this.playerX, h.z - this.playerZ);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  private performMeleeHit(range: number, damage: number) {
    const fx = Math.sin(this.playerYaw);
    const fz = Math.cos(this.playerYaw);

    // Hit witches flying within reach
    for (const w of this.witches) {
      if (!w.alive) continue;
      const dx = w.x - this.playerX;
      const dz = w.z - this.playerZ;
      const d = Math.hypot(dx, dz);
      const dy = Math.abs(w.y - (this.playerY + 1.5));
      if (d < range + 2.2 && dy < 7.5) {
        const dot = (dx * fx + dz * fz) / (d || 1);
        if (dot > -0.25) {
          this.damageWitch(w, damage);
        }
      }
    }

    // Hit hostile predators or rats
    for (const a of this.animals) {
      if (!a.alive || a.isAlly || a.isFish || a.isFlying) continue;
      if (!a.isPredator && a.species !== 'rat') continue;
      const d = Math.hypot(a.x - this.playerX, a.z - this.playerZ);
      if (d < range) {
        this.damageAnimal(a, damage);
      }
    }
  }

  private firePlayerProjectile(kind: 'arrow' | 'fire', speed: number, damage: number) {
    // Auto-aim gently toward nearest witch or predator inside forward cone!
    let dirX = Math.sin(this.playerYaw);
    let dirY = 0.08;
    let dirZ = Math.cos(this.playerYaw);

    let bestScore = -1;
    let target: { x: number; y: number; z: number } | null = null;
    for (const w of this.witches) {
      if (!w.alive) continue;
      const dx = w.x - this.playerX;
      const dy = w.y + 1.2 - (this.playerY + 1.9);
      const dz = w.z - this.playerZ;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 68) continue;
      const dot = (dx * dirX + dz * dirZ) / (Math.hypot(dx, dz) || 1);
      if (dot > 0.35 && dot / (dist * 0.05 + 1) > bestScore) {
        bestScore = dot / (dist * 0.05 + 1);
        target = { x: w.x, y: w.y + 1.15, z: w.z };
      }
    }
    if (!target) {
      for (const a of this.animals) {
        if (!a.alive || !a.isPredator) continue;
        const dx = a.x - this.playerX;
        const dz = a.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist > 45) continue;
        const dot = (dx * dirX + dz * dirZ) / (dist || 1);
        if (dot > 0.45 && dot / (dist * 0.05 + 1) > bestScore) {
          bestScore = dot / (dist * 0.05 + 1);
          target = { x: a.x, y: a.y + 0.9, z: a.z };
        }
      }
    }

    if (target) {
      const dx = target.x - this.playerX;
      const dy = target.y - (this.playerY + 2.0);
      const dz = target.z - this.playerZ;
      const len = Math.hypot(dx, dy, dz) || 1;
      dirX = dx / len;
      dirY = dy / len;
      dirZ = dz / len;
    }

    const mat =
      kind === 'fire'
        ? new THREE.MeshBasicMaterial({ color: 0xff8c24 })
        : new THREE.MeshStandardMaterial({ color: 0xd9c28d, roughness: 0.6 });
    const mesh = new THREE.Mesh(kind === 'fire' ? this.fireGeo : this.arrowGeo, mat);
    const sy = this.playerY + (this.mountedHorse ? 2.8 : 1.75);
    mesh.position.set(this.playerX, sy, this.playerZ);
    mesh.lookAt(this.playerX + dirX * 4, sy + dirY * 4, this.playerZ + dirZ * 4);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      x: this.playerX,
      y: sy,
      z: this.playerZ,
      vx: dirX * speed,
      vy: dirY * speed + (target ? 1.2 : 1.6),
      vz: dirZ * speed,
      fromPlayer: true,
      kind,
      life: 2.6,
      damage,
    });
  }

  private damageWitch(w: WitchEntity, dmg: number) {
    if (!w.alive) return;
    w.hp -= dmg;
    w.flashTimer = 0.14;
    this.sound.playHit(w.isBoss);
    this.spawnParticles(w.x, w.y + 1.1, w.z, w.isBoss ? 0xff4080 : 0xa54dff, 10);
    if (w.hp <= 0) {
      w.alive = false;
      this.scene.remove(w.rig.group);
      this.witchesDefeated += 1;
      this.score += w.isBoss ? 500 : 120;
      this.health = Math.min(this.maxHealth, this.health + (w.isBoss ? 18 : 6));
      this.spawnParticles(w.x, w.y + 1.2, w.z, 0x7eff5c, 22);
    }
  }

  private damageAnimal(a: AnimalEntity, dmg: number) {
    if (!a.alive) return;
    a.hp -= dmg;
    this.sound.playHit(a.species === 'lion' || a.species === 'ours');
    this.spawnParticles(a.x, a.y + 0.8, a.z, 0xd9534f, 8);
    if (a.hp <= 0) {
      a.alive = false;
      a.rig.group.visible = false;
      a.respawnTimer = 28;
      this.score += a.isPredator ? 80 : 20;
    }
  }

  private spawnParticles(x: number, y: number, z: number, color: number, count: number) {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 9,
        vy: 2 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 9,
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
      });
    }
  }

  // Input listeners
  private onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (this.phase !== 'playing') {
      if (k === 'enter' || k === ' ') this.startGame();
      return;
    }
    if (k === ' ') this.triggerJump();
    else if (k === 'e') this.triggerInteract();
    else if (k === 'f') this.dismountHorse();
    else if (k === '1') this.setWeapon('sword');
    else if (k === '2') this.setWeapon('bow');
    else if (k === '3') this.setWeapon('spear');
    else if (k === 'j' || k === 'k') this.triggerAttack();
    else if (k === 'n') this.toggleDayNight();
    else if (k === 'c') this.cycleCamera();
    else if (k === 't') this.rallyDogs();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    if (e.button === 0) {
      this.isDragging = true;
      this.pointerMoved = 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.pointerMoved += Math.abs(dx) + Math.abs(dy);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, -0.1, 0.95);
  };

  private onPointerUp = () => {
    if (this.isDragging && this.pointerMoved < 6 && this.phase === 'playing') {
      this.triggerAttack();
    }
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.012, 6, 26);
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: true });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.phase === 'playing') this.triggerAttack();
    });
  }

  private resolveCollisions(x: number, z: number, radius: number): { x: number; z: number } {
    let rx = x;
    let rz = z;
    // Playable mountain valley boundary
    const dist = Math.hypot(rx, rz);
    if (dist > PLAY_RADIUS) {
      rx = (rx / dist) * PLAY_RADIUS;
      rz = (rz / dist) * PLAY_RADIUS;
    }
    // Houses
    for (let i = 0; i < VILLAGE_HOUSES.length; i++) {
      const h = VILLAGE_HOUSES[i];
      const dx = rx - h.x;
      const dz = rz - h.z;
      const d = Math.hypot(dx, dz);
      const minD = h.radius + radius;
      if (d < minD && d > 0.001) {
        rx = h.x + (dx / d) * minD;
        rz = h.z + (dz / d) * minD;
      }
    }
    // Tree trunks
    for (let i = 0; i < this.world.treeObstacles.length; i++) {
      const t = this.world.treeObstacles[i];
      const dx = rx - t.x;
      const dz = rz - t.z;
      const d = Math.hypot(dx, dz);
      const minD = t.radius + radius;
      if (d < minD && d > 0.001) {
        rx = t.x + (dx / d) * minD;
        rz = t.z + (dz / d) * minD;
      }
    }
    return { x: rx, z: rz };
  }

  private updateDayNightAndAtmosphere(dt: number) {
    if (this.phase === 'playing') {
      // Full natural cycle ~160s (slightly faster dusk/dawn progression)
      this.timeOfDay = (this.timeOfDay + dt * 0.0062) % 1.0;
    }
    const sunAngle = this.timeOfDay * Math.PI * 2;
    const sunElev = Math.sin(sunAngle); // > 0 day, < 0 night
    _sunDir.set(Math.cos(sunAngle) * 0.85, Math.max(-0.5, sunElev), 0.35).normalize();
    _moonDir.set(-_sunDir.x, Math.max(-0.5, -sunElev), -0.35).normalize();

    const nightF = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(sunElev, 0.12, -0.25, 0, 1), 0, 1);
    const duskF = THREE.MathUtils.clamp(1 - Math.abs(sunElev) * 3.8, 0, 1);

    // Check transitions into Night (spawns Witches!) and Dawn (clears Witches!)
    if (this.phase === 'playing') {
      if (!this.isNight && nightF > 0.72) {
        this.isNight = true;
        this.spawnWitchWave();
      } else if (this.isNight && nightF < 0.28) {
        this.isNight = false;
        this.clearWitches();
        this.day += 1;
        this.health = Math.min(this.maxHealth, this.health + 25);
        this.showBanner(`Aube du Jour ${this.day}`, 'Vous avez survécu à la nuit !', 'dawn', 3.5);
      }
    }

    // Dynamic Sky & Fog colors
    const dayTop = _cTmp1.setHex(0x2867a8);
    const nightTop = _cTmp2.setHex(0x091124);
    this.world.skyMat.uniforms.uTopColor.value.copy(dayTop).lerp(nightTop, nightF);

    const dayHor = _cTmp1.setHex(0xa8cde8);
    const duskHor = _cTmp2.setHex(0xe88b5a);
    dayHor.lerp(duskHor, duskF * 0.82);
    const nightHor = _cTmp2.setHex(0x16223d);
    dayHor.lerp(nightHor, nightF);
    this.world.skyMat.uniforms.uHorizonColor.value.copy(dayHor);
    this.world.skyMat.uniforms.uSunDir.value.copy(_sunDir);
    this.world.skyMat.uniforms.uMoonDir.value.copy(_moonDir);
    this.world.skyMat.uniforms.uNightFactor.value = nightF;

    this.scene.background = dayHor.clone();
    this.fog.color.copy(dayHor);
    this.fog.density = THREE.MathUtils.lerp(0.004, 0.0068, nightF);

    // Water shader uniforms
    this.world.waterMat.uniforms.uTime.value = this.elapsed;
    this.world.waterMat.uniforms.uSunDir.value.copy(nightF > 0.5 ? _moonDir : _sunDir);
    this.world.waterMat.uniforms.uSkyColor.value.copy(dayHor);
    this.world.waterMat.uniforms.uFogColor.value.copy(dayHor);
    this.world.waterMat.uniforms.uFogDensity.value = this.fog.density;
    this.world.waterMat.uniforms.uLightColor.value.setHex(nightF > 0.5 ? 0x9ec5ff : 0xfff0d4);

    // Stars & glowing windows & campfires
    (this.world.starPoints.material as THREE.PointsMaterial).opacity = THREE.MathUtils.clamp((nightF - 0.15) * 1.2, 0, 1);
    this.world.windowEmissiveMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 2.2, nightF);
    this.world.ambientMat.color.setHex(nightF > 0.45 ? 0x9dff80 : 0xffefad);
    this.world.ambientMat.opacity = THREE.MathUtils.lerp(0.32, 0.82, nightF);

    for (let i = 0; i < this.world.campfires.length; i++) {
      const cf = this.world.campfires[i];
      const flick = Math.sin(this.elapsed * 14 + i * 3) * 0.16 + Math.cos(this.elapsed * 22 + i) * 0.1;
      cf.light.intensity = THREE.MathUtils.lerp(7, 26, nightF) * (1 + flick);
      for (let j = 0; j < cf.flames.length; j++) {
        cf.flames[j].scale.y = 0.88 + Math.sin(this.elapsed * 13 + j * 2 + i) * 0.24;
      }
    }

    // Gently bob the lake rowboat
    this.world.rowboat.position.y = WATER_LEVEL + 0.04 + Math.sin(this.elapsed * 1.7) * 0.09;
    this.world.rowboat.rotation.z = Math.sin(this.elapsed * 1.2) * 0.045;

    // 3-point Light rig tracking player tightly for razor-sharp shadows
    const activeDir = nightF > 0.55 ? _moonDir : _sunDir;
    this.keyLight.position.set(
      this.playerX + activeDir.x * 75,
      this.playerY + Math.max(24, activeDir.y * 85),
      this.playerZ + activeDir.z * 75,
    );
    this.keyLight.target.position.set(this.playerX, this.playerY, this.playerZ);
    this.keyLight.color.setHex(nightF > 0.55 ? 0x92b4e8 : duskF > 0.35 ? 0xffb67a : 0xfff3db);
    this.keyLight.intensity = THREE.MathUtils.lerp(2.45, 1.05, nightF);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.92, 0.42, nightF);
    this.hemiLight.color.setHex(nightF > 0.55 ? 0x3b588f : 0xaad2f5);
  }

  private updatePlayer(dt: number) {
    if (this.phase !== 'playing') {
      // Gentle idle cape & weapon breathing
      if (this.playerRig.cape) {
        this.playerRig.cape.rotation.x = Math.sin(this.elapsed * 2.2) * 0.06;
      }
      return;
    }

    // Movement input (supports WASD, ZQSD French layout, Arrow keys, & touch!)
    let forward = this.touchMove.y;
    let right = this.touchMove.x;
    if (this.keys.has('w') || this.keys.has('z') || this.keys.has('arrowup')) forward += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) forward -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) right += 1;
    if (this.keys.has('a') || this.keys.has('q') || this.keys.has('arrowleft')) right -= 1;

    // Gentle manual camera turn with O/P or bracket keys if user doesn't drag
    const inputLen = Math.hypot(forward, right);
    const moving = inputLen > 0.05;
    if (moving) {
      forward /= inputLen;
      right /= inputLen;
    }

    const wantSprint = this.keys.has('shift') && moving && this.stamina > 4;
    if (wantSprint) {
      this.stamina = Math.max(0, this.stamina - (this.mountedHorse ? 14 : 20) * dt);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + 18 * dt);
    }

    const speed = this.mountedHorse
      ? wantSprint
        ? 23.5
        : 14.5
      : wantSprint
        ? 13.8
        : 8.6;

    // Camera-relative movement direction
    const camF_x = -Math.sin(this.camYaw);
    const camF_z = -Math.cos(this.camYaw);
    const camR_x = Math.cos(this.camYaw);
    const camR_z = -Math.sin(this.camYaw);

    if (moving) {
      const mx = camF_x * forward + camR_x * right;
      const mz = camF_z * forward + camR_z * right;
      const targetYaw = Math.atan2(mx, mz);
      // Shortest-angle lerp for natural turning
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * (this.mountedHorse ? 8.5 : 12));

      const nextPos = this.resolveCollisions(this.playerX + mx * speed * dt, this.playerZ + mz * speed * dt, 0.72);
      this.playerX = nextPos.x;
      this.playerZ = nextPos.z;
    }

    // Gravity & ground following (allows wading gently in shallow water, prevents drowning)
    const rawGroundY = getTerrainHeight(this.playerX, this.playerZ);
    const groundY = Math.max(WATER_LEVEL - 0.5, rawGroundY);
    this.playerVY -= 24 * dt;
    this.playerY += this.playerVY * dt;
    if (this.playerY <= groundY) {
      this.playerY = groundY;
      this.playerVY = 0;
      this.onGround = true;
    }

    // Campfire healing near warm village fires!
    for (const cp of CAMPFIRE_POSITIONS) {
      if (Math.hypot(this.playerX - cp.x, this.playerZ - cp.z) < 6.2) {
        this.health = Math.min(this.maxHealth, this.health + 4.5 * dt);
      }
    }

    // Sync player or mounted horse visual & animations
    if (this.mountedHorse) {
      const h = this.mountedHorse;
      h.x = this.playerX;
      h.y = this.playerY;
      h.z = this.playerZ;
      h.yaw = this.playerYaw;
      h.rig.group.position.set(h.x, h.y, h.z);
      h.rig.group.rotation.y = h.yaw;

      if (moving) {
        h.gallopPhase += dt * (wantSprint ? 15 : 10);
        this.hoofTimer -= dt;
        if (this.hoofTimer <= 0 && this.onGround) {
          this.hoofTimer = wantSprint ? 0.24 : 0.38;
          this.sound.playHoofStep();
        }
      }
      this.animateQuadruped(h.rig, moving ? (wantSprint ? 0.68 : 0.45) : 0, h.gallopPhase);
      this.playerRig.group.position.set(h.x, h.y + 1.56, h.z - 0.0);
      this.playerRig.group.rotation.y = h.yaw;
      if (this.playerRig.legs) {
        this.playerRig.legs[0].rotation.x = -0.8;
        this.playerRig.legs[1].rotation.x = -0.8;
      }
    } else {
      this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.group.rotation.y = this.playerYaw;
      if (moving) {
        this.walkPhase += dt * (wantSprint ? 13 : 9);
      }
      const swing = moving ? Math.sin(this.walkPhase) * (wantSprint ? 0.65 : 0.45) : 0;
      if (this.playerRig.legs) {
        this.playerRig.legs[0].rotation.x = swing;
        this.playerRig.legs[1].rotation.x = -swing;
      }
    }

    if (this.playerRig.cape) {
      this.playerRig.cape.rotation.x = moving ? 0.38 + Math.sin(this.elapsed * 9) * 0.14 : Math.sin(this.elapsed * 2.5) * 0.08;
    }

    // Sword slash animation & arc VFX
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const t = 1 - this.attackTimer / 0.28;
      if (this.playerRig.weaponPivot) {
        this.playerRig.weaponPivot.rotation.x = -1.2 + t * 2.4;
      }
      this.swordSlashArc.position.set(this.playerX, this.playerY + (this.mountedHorse ? 2.2 : 1.3), this.playerZ);
      this.swordSlashArc.rotation.y = this.playerYaw - Math.PI / 2;
      (this.swordSlashArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.72;
    } else {
      if (this.playerRig.weaponPivot) {
        this.playerRig.weaponPivot.rotation.x = THREE.MathUtils.lerp(this.playerRig.weaponPivot.rotation.x, 0, Math.min(1, dt * 12));
      }
      (this.swordSlashArc.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    // Update active lasso catching visual
    if (this.catchingHorse && !this.catchingHorse.tamed) {
      const h = this.catchingHorse;
      const d = Math.hypot(h.x - this.playerX, h.z - this.playerZ);
      if (d > 10.5) {
        this.catchingHorse = null;
        this.lassoLine.visible = false;
      } else {
        this.lassoLine.visible = true;
        const pos = this.lassoGeo.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, this.playerX, this.playerY + 1.35, this.playerZ);
        pos.setXYZ(1, h.x, h.y + 1.5, h.z);
        pos.needsUpdate = true;
        // Auto-progress slowly if holding E or staying close!
        if (this.keys.has('e')) {
          this.startOrAdvanceCatch(h, dt * 0.65);
        }
      }
    } else {
      this.lassoLine.visible = false;
    }
  }

  private animateQuadruped(rig: AnimatedRig, amp: number, phase: number) {
    if (!rig.legs || rig.legs.length < 4) return;
    rig.legs[0].rotation.x = Math.sin(phase) * amp;
    rig.legs[1].rotation.x = Math.sin(phase + Math.PI) * amp;
    rig.legs[2].rotation.x = Math.sin(phase + Math.PI) * amp;
    rig.legs[3].rotation.x = Math.sin(phase) * amp;
    if (rig.tail) {
      rig.tail.rotation.y = Math.sin(phase * 0.6) * 0.25;
    }
  }

  private updateHorses(dt: number) {
    for (const h of this.horses) {
      if (h.mounted) continue;
      const dPlayer = Math.hypot(h.x - this.playerX, h.z - this.playerZ);
      if (!h.tamed) {
        // Free wild horse behavior: grazes peacefully, bolts playfully if player rushes too close!
        if (this.phase === 'playing' && dPlayer < 6.2 && this.catchingHorse !== h) {
          h.spookTimer = 1.6;
          const awayX = (h.x - this.playerX) / (dPlayer || 1);
          const awayZ = (h.z - this.playerZ) / (dPlayer || 1);
          h.targetX = THREE.MathUtils.clamp(h.x + awayX * 14, -PLAY_RADIUS * 0.78, PLAY_RADIUS * 0.78);
          h.targetZ = THREE.MathUtils.clamp(h.z + awayZ * 14, -PLAY_RADIUS * 0.78, PLAY_RADIUS * 0.78);
        }
      } else {
        // Tamed horse waits calmly or trots nearer if far from owner
        h.catchProgress = 1;
      }

      h.wanderTimer -= dt;
      if (h.wanderTimer <= 0 && !h.tamed) {
        h.wanderTimer = 3.5 + Math.random() * 5;
        const p = this.findSafeLandPos(h.x, h.z, 6, 22);
        h.targetX = p.x;
        h.targetZ = p.z;
      }

      const dx = h.targetX - h.x;
      const dz = h.targetZ - h.z;
      const dist = Math.hypot(dx, dz);
      const targetSpeed = h.tamed ? 0 : h.spookTimer > 0 ? 7.6 : dist > 1.4 ? 2.8 : 0;
      if (h.spookTimer > 0) h.spookTimer -= dt;

      if (targetSpeed > 0.1 && dist > 1.0) {
        const yawTarget = Math.atan2(dx, dz);
        let diff = yawTarget - h.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        h.yaw += diff * Math.min(1, dt * 4.5);
        const nx = h.x + (dx / dist) * targetSpeed * dt;
        const nz = h.z + (dz / dist) * targetSpeed * dt;
        const ny = getTerrainHeight(nx, nz);
        if (ny > WATER_LEVEL + 0.65 && ny < 21) {
          h.x = nx;
          h.z = nz;
          h.y = ny;
        }
        h.gallopPhase += dt * targetSpeed * 1.9;
        this.animateQuadruped(h.rig, h.spookTimer > 0 ? 0.62 : 0.34, h.gallopPhase);
      } else {
        this.animateQuadruped(h.rig, 0, h.gallopPhase);
        if (h.rig.neck) {
          h.rig.neck.rotation.x = -0.58 + Math.sin(this.elapsed * 1.2 + h.id) * 0.16;
        }
      }

      h.rig.group.position.set(h.x, h.y, h.z);
      h.rig.group.rotation.y = h.yaw;
    }
  }

  private updateAnimals(dt: number) {
    for (const a of this.animals) {
      if (!a.alive) {
        a.respawnTimer -= dt;
        if (a.respawnTimer <= 0) {
          a.alive = true;
          a.hp = a.maxHp;
          a.rig.group.visible = true;
        }
        continue;
      }

      a.attackCooldown = Math.max(0, a.attackCooldown - dt);

      if (a.isFlying) {
        a.orbitAngle += dt * (a.species === 'aigle' ? 0.24 : 0.55);
        const nx = a.homeX + Math.cos(a.orbitAngle) * a.orbitRadius;
        const nz = a.homeZ + Math.sin(a.orbitAngle) * a.orbitRadius;
        a.yaw = Math.atan2(nx - a.x, nz - a.z);
        a.x = nx;
        a.z = nz;
        a.y = a.altitude + Math.sin(this.elapsed * 0.8 + a.phase) * 2.5;
        a.rig.group.position.set(a.x, a.y, a.z);
        a.rig.group.rotation.y = a.yaw;
        const flap = Math.sin(this.elapsed * (a.species === 'aigle' ? 3.5 : 10) + a.phase) * (a.species === 'aigle' ? 0.34 : 0.62);
        if (a.rig.leftWing) a.rig.leftWing.rotation.z = flap;
        if (a.rig.rightWing) a.rig.rightWing.rotation.z = -flap;
        continue;
      }

      if (a.isFish) {
        a.orbitAngle += dt * 0.42;
        const nx = LAKE_CENTER_X + Math.cos(a.orbitAngle) * a.orbitRadius;
        const nz = LAKE_CENTER_Z + Math.sin(a.orbitAngle) * (a.orbitRadius * 0.72);
        a.yaw = Math.atan2(nx - a.x, nz - a.z);
        a.x = nx;
        a.z = nz;
        a.rig.group.position.set(a.x, a.y, a.z);
        a.rig.group.rotation.y = a.yaw;
        if (a.rig.tail) {
          a.rig.tail.rotation.y = Math.sin(this.elapsed * 8 + a.phase) * 0.42;
        }
        continue;
      }

      let moveSpeed = a.species === 'rat' ? 3.4 : a.species === 'lapin' ? 3.8 : 2.1;
      const dPlayer = Math.hypot(a.x - this.playerX, a.z - this.playerZ);

      // Loyal Shepherd Dogs follow player and attack threats!
      if (a.isAlly) {
        let threatX = 0;
        let threatZ = 0;
        let foundWitch: WitchEntity | null = null;
        let foundPred: AnimalEntity | null = null;
        for (const w of this.witches) {
          if (w.alive && Math.hypot(w.x - this.playerX, w.z - this.playerZ) < 28) {
            foundWitch = w;
            threatX = w.x;
            threatZ = w.z;
            break;
          }
        }
        if (!foundWitch) {
          for (const p of this.animals) {
            if (p.alive && p.isPredator && Math.hypot(p.x - this.playerX, p.z - this.playerZ) < 20) {
              foundPred = p;
              threatX = p.x;
              threatZ = p.z;
              break;
            }
          }
        }
        if (foundWitch || foundPred) {
          a.targetX = threatX;
          a.targetZ = threatZ;
          moveSpeed = 6.8;
          if (Math.hypot(a.x - threatX, a.z - threatZ) < 3.2 && a.attackCooldown <= 0) {
            a.attackCooldown = 1.1;
            if (foundPred) this.damageAnimal(foundPred, 16);
            else if (foundWitch) this.damageWitch(foundWitch, 14);
            this.sound.playDogBark();
          }
        } else if (dPlayer > 8.5) {
          a.targetX = this.playerX + Math.cos(a.id * 1.9) * 3.8;
          a.targetZ = this.playerZ + Math.sin(a.id * 1.9) * 3.8;
          moveSpeed = dPlayer > 18 ? 7.8 : 4.2;
        }
      } else if (a.isPredator && this.phase === 'playing') {
        // Lions, Wolves, Bears, Boars patrol and engage player if player steps too close!
        if (dPlayer < 16) {
          a.targetX = this.playerX;
          a.targetZ = this.playerZ;
          moveSpeed = a.species === 'lion' || a.species === 'loup' ? 5.6 : 4.2;
          if (dPlayer < 2.6 && a.attackCooldown <= 0) {
            a.attackCooldown = 1.45;
            this.health = Math.max(0, this.health - (a.species === 'ours' || a.species === 'lion' ? 11 : 7));
            this.damageFlash = 0.25;
            if (a.species === 'lion') this.sound.playLionRoar();
            else this.sound.playHit(false);
            if (this.health <= 0) {
              this.phase = 'gameover';
              this.emitHud();
            }
          }
        }
      }

      a.wanderTimer -= dt;
      if (a.wanderTimer <= 0 && !a.isAlly) {
        a.wanderTimer = 2.5 + Math.random() * 4.5;
        const p = this.findSafeLandPos(a.homeX, a.homeZ, 2, 16);
        a.targetX = p.x;
        a.targetZ = p.z;
      }

      const dx = a.targetX - a.x;
      const dz = a.targetZ - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.8) {
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - a.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.yaw += diff * Math.min(1, dt * 6);
        const nx = a.x + (dx / dist) * moveSpeed * dt;
        const nz = a.z + (dz / dist) * moveSpeed * dt;
        const ny = getTerrainHeight(nx, nz);
        if (ny > WATER_LEVEL + 0.5 && ny < 26) {
          a.x = nx;
          a.z = nz;
          a.y = ny + (a.species === 'lapin' ? Math.abs(Math.sin(this.elapsed * 9 + a.phase)) * 0.28 : 0);
        }
        a.phase += dt * moveSpeed * 2.4;
        this.animateQuadruped(a.rig, 0.45, a.phase);
      } else {
        this.animateQuadruped(a.rig, 0, a.phase);
      }

      a.rig.group.position.set(a.x, a.y, a.z);
      a.rig.group.rotation.y = a.yaw;
    }
  }

  private updateGuards(dt: number) {
    for (const g of this.guards) {
      g.attackCooldown = Math.max(0, g.attackCooldown - dt);
      let nearestWitch: WitchEntity | null = null;
      let bestD = 38;
      for (const w of this.witches) {
        if (!w.alive) continue;
        const d = Math.hypot(w.x - g.x, w.z - g.z);
        if (d < bestD) {
          bestD = d;
          nearestWitch = w;
        }
      }
      if (nearestWitch) {
        g.yaw = Math.atan2(nearestWitch.x - g.x, nearestWitch.z - g.z);
        if (g.attackCooldown <= 0) {
          g.attackCooldown = 1.9;
          // Allied guard fires arrow straight at night witch!
          const dx = nearestWitch.x - g.x;
          const dy = nearestWitch.y + 1.0 - (g.y + 1.6);
          const dz = nearestWitch.z - g.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const mat = new THREE.MeshStandardMaterial({ color: 0xe6d4a8 });
          const m = new THREE.Mesh(this.arrowGeo, mat);
          m.position.set(g.x, g.y + 1.6, g.z);
          m.lookAt(nearestWitch.x, nearestWitch.y + 1.0, nearestWitch.z);
          this.scene.add(m);
          this.projectiles.push({
            mesh: m,
            x: g.x,
            y: g.y + 1.6,
            z: g.z,
            vx: (dx / len) * 34,
            vy: (dy / len) * 34 + 0.8,
            vz: (dz / len) * 34,
            fromPlayer: true,
            kind: 'arrow',
            life: 2.2,
            damage: 16,
          });
        }
      } else {
        g.patrolAngle += dt * 0.35;
        const tx = g.homeX + Math.cos(g.patrolAngle) * 4.5;
        const tz = g.homeZ + Math.sin(g.patrolAngle) * 4.5;
        g.yaw = Math.atan2(tx - g.x, tz - g.z);
        g.x = tx;
        g.z = tz;
        g.y = getTerrainHeight(g.x, g.z);
        g.walkPhase += dt * 5;
        if (g.rig.legs) {
          g.rig.legs[0].rotation.x = Math.sin(g.walkPhase) * 0.35;
          g.rig.legs[1].rotation.x = -Math.sin(g.walkPhase) * 0.35;
        }
      }
      g.rig.group.position.set(g.x, g.y, g.z);
      g.rig.group.rotation.y = g.yaw;
    }
  }

  private updateWitches(dt: number) {
    let aliveCount = 0;
    for (const w of this.witches) {
      if (!w.alive) continue;
      aliveCount++;
      w.orbitAngle += dt * (w.isBoss ? 0.45 : 0.62);
      const tx = this.playerX + Math.cos(w.orbitAngle) * w.orbitDist;
      const tz = this.playerZ + Math.sin(w.orbitAngle) * w.orbitDist;
      const ty = Math.max(WATER_LEVEL + w.hoverHeight, getTerrainHeight(tx, tz) + w.hoverHeight) + Math.sin(this.elapsed * 2.2 + w.bobPhase) * 1.1;

      w.x = THREE.MathUtils.lerp(w.x, tx, Math.min(1, dt * 1.6));
      w.z = THREE.MathUtils.lerp(w.z, tz, Math.min(1, dt * 1.6));
      w.y = THREE.MathUtils.lerp(w.y, ty, Math.min(1, dt * 2.0));
      w.yaw = Math.atan2(this.playerX - w.x, this.playerZ - w.z);

      w.rig.group.position.set(w.x, w.y, w.z);
      w.rig.group.rotation.y = w.yaw;
      if (w.rig.auraMesh) {
        w.rig.auraMesh.rotation.z += dt * 2.4;
      }

      if (w.flashTimer > 0) {
        w.flashTimer -= dt;
        w.rig.group.scale.setScalar((w.isBoss ? 1.45 : 1.0) * 1.08);
      } else {
        w.rig.group.scale.setScalar(w.isBoss ? 1.45 : 1.0);
      }

      // Throw glowing hex orbs at the player during the night raid!
      w.fireCooldown -= dt;
      if (w.fireCooldown <= 0 && this.phase === 'playing') {
        w.fireCooldown = (w.isBoss ? 2.1 : 3.2) + Math.random() * 1.8;
        const dx = this.playerX - w.x;
        const dy = this.playerY + 1.3 - (w.y + 1.2);
        const dz = this.playerZ - w.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const mat = new THREE.MeshBasicMaterial({ color: w.isBoss ? 0xff4080 : 0x7eff5c });
        const orb = new THREE.Mesh(this.hexGeo, mat);
        orb.position.set(w.x, w.y + 1.2, w.z);
        this.scene.add(orb);
        this.projectiles.push({
          mesh: orb,
          x: w.x,
          y: w.y + 1.2,
          z: w.z,
          vx: (dx / len) * (w.isBoss ? 19 : 14),
          vy: (dy / len) * (w.isBoss ? 19 : 14),
          vz: (dz / len) * (w.isBoss ? 19 : 14),
          fromPlayer: false,
          kind: 'hex',
          life: 4.0,
          damage: w.isBoss ? 14 : 9,
        });
        this.sound.playWitchSpell();
      }
    }

    // Victory early if all witches of the wave are defeated!
    if (this.isNight && this.phase === 'playing' && this.witches.length > 0 && aliveCount === 0) {
      this.isNight = false;
      this.timeOfDay = 0.14;
      this.day += 1;
      this.score += 300;
      this.health = Math.min(this.maxHealth, this.health + 30);
      this.witches = [];
      this.showBanner(`Victoire de la Nuit ${this.day - 1} !`, 'Toutes les sorcières ont été vaincues · Bonus +300', 'dawn', 4.5);
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind === 'arrow') p.vy -= 4.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let remove = p.life <= 0 || p.y < getTerrainHeight(p.x, p.z) - 0.3;

      if (!remove && p.fromPlayer) {
        for (const w of this.witches) {
          if (!w.alive) continue;
          if (Math.hypot(p.x - w.x, p.y - (w.y + 1.2), p.z - w.z) < (w.isBoss ? 2.6 : 1.9)) {
            this.damageWitch(w, p.damage);
            remove = true;
            break;
          }
        }
        if (!remove) {
          for (const a of this.animals) {
            if (!a.alive || !a.isPredator) continue;
            if (Math.hypot(p.x - a.x, p.y - (a.y + 0.9), p.z - a.z) < 1.8) {
              this.damageAnimal(a, p.damage);
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !p.fromPlayer && this.phase === 'playing') {
        if (Math.hypot(p.x - this.playerX, p.y - (this.playerY + 1.4), p.z - this.playerZ) < 1.65) {
          this.health = Math.max(0, this.health - p.damage);
          this.damageFlash = 0.25;
          this.sound.playHit(true);
          this.spawnParticles(p.x, p.y, p.z, 0x7eff5c, 9);
          remove = true;
          if (this.health <= 0) {
            this.phase = 'gameover';
            this.emitHud();
          }
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number) {
    if (this.phase === 'title') {
      // Sweeping cinematic live aerial orbit over mountain valley, lake, village & horses!
      const ang = this.elapsed * 0.14;
      const desiredX = Math.cos(ang) * 62 + 8;
      const desiredZ = Math.sin(ang) * 58 + 2;
      const desiredY = 23 + Math.sin(this.elapsed * 0.22) * 3.5;
      _v1.set(desiredX, desiredY, desiredZ);
      _v2.set(12, 5.5, -2);
      this.camPosCurrent.lerp(_v1, Math.min(1, dt * 2.5));
      this.camLookCurrent.lerp(_v2, Math.min(1, dt * 2.5));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(this.camLookCurrent);
      return;
    }

    const modeDist = this.cameraMode === 'close' ? 7.2 : this.cameraMode === 'overhead' ? 23.0 : this.camDist;
    const modePitch = this.cameraMode === 'overhead' ? 0.88 : this.camPitch;
    const horiz = Math.cos(modePitch) * modeDist;
    const vert = Math.sin(modePitch) * modeDist + (this.mountedHorse ? 3.2 : 2.3);

    const tx = this.playerX + Math.sin(this.camYaw) * horiz;
    const tz = this.playerZ + Math.cos(this.camYaw) * horiz;
    const minTerrainH = getTerrainHeight(tx, tz) + 2.1;
    const ty = Math.max(minTerrainH, this.playerY + vert);

    _v1.set(tx, ty, tz);
    _v2.set(this.playerX, this.playerY + (this.mountedHorse ? 2.4 : 1.75), this.playerZ);

    const smooth = 1 - Math.exp(-8.5 * dt);
    this.camPosCurrent.lerp(_v1, smooth);
    this.camLookCurrent.lerp(_v2, smooth);
    this.camera.position.copy(this.camPosCurrent);
    this.camera.lookAt(this.camLookCurrent);

    // Subtle dynamic FOV boost when galloping on horseback!
    const targetFov = this.mountedHorse && this.keys.has('shift') ? 66 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud() {
    const minimapEntities: MinimapEntity[] = [];
    for (const h of VILLAGE_HOUSES) {
      minimapEntities.push({ x: h.x, z: h.z, kind: 'house' });
    }
    for (const h of this.horses) {
      if (!h.mounted) minimapEntities.push({ x: h.x, z: h.z, kind: h.tamed ? 'horse_tamed' : 'horse_wild' });
    }
    for (const g of this.guards) {
      minimapEntities.push({ x: g.x, z: g.z, kind: 'guard' });
    }
    for (const a of this.animals) {
      if (!a.alive || a.isFlying || a.isFish) continue;
      minimapEntities.push({
        x: a.x,
        z: a.z,
        kind: a.isAlly ? 'dog' : a.isPredator ? 'predator' : 'prey',
      });
    }
    for (const w of this.witches) {
      if (w.alive) minimapEntities.push({ x: w.x, z: w.z, kind: 'witch' });
    }

    let nearbyPrompt: HudSnapshot['nearbyPrompt'] = null;
    if (this.phase === 'playing') {
      if (this.mountedHorse) {
        nearbyPrompt = {
          action: 'F',
          label: `Descendre du cheval (${HORSE_COAT_LABELS[this.mountedHorse.coat]})`,
        };
      } else {
        const nearH = this.findNearestHorse(7.8);
        if (nearH) {
          nearbyPrompt = nearH.tamed
            ? { action: 'E', label: `Monter (${HORSE_COAT_LABELS[nearH.coat]})` }
            : {
                action: 'E',
                label: `Attraper le cheval sauvage (${HORSE_COAT_LABELS[nearH.coat]})`,
                progress: nearH.catchProgress > 0 ? nearH.catchProgress : undefined,
              };
        }
      }
    }

    const aliveWitches = this.witches.filter((w) => w.alive).length;
    const tamedCount = this.horses.filter((h) => h.tamed).length;

    this.onHudUpdate({
      phase: this.phase,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      score: this.score,
      day: this.day,
      isNight: this.isNight,
      timeOfDay: this.timeOfDay,
      witchesRemaining: aliveWitches,
      witchesDefeated: this.witchesDefeated,
      horsesTamed: tamedCount,
      totalWildHorses: this.horses.length,
      isMounted: !!this.mountedHorse,
      mountedHorseCoat: this.mountedHorse ? HORSE_COAT_LABELS[this.mountedHorse.coat] : null,
      activeWeapon: this.activeWeapon,
      cameraMode: this.cameraMode,
      muted: this.sound.isMuted(),
      nearbyPrompt,
      banner: this.banner,
      playerPos: { x: this.playerX, z: this.playerZ, yaw: this.playerYaw },
      minimapEntities,
      animalCount: this.animals.filter((a) => a.alive).length,
      dogsAllied: this.animals.filter((a) => a.species === 'chien' && a.alive).length,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.banner = null;
      }
      if (this.damageFlash > 0) {
        this.damageFlash = Math.max(0, this.damageFlash - dt);
      }

      this.updateDayNightAndAtmosphere(dt);
      this.updatePlayer(dt);
      this.updateHorses(dt);
      this.updateAnimals(dt);
      this.updateGuards(dt);
      this.updateWitches(dt);
      this.updateProjectiles(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);

      // Gentle ambient pollen/firefly drift
      this.world.ambientParticles.position.y = Math.sin(this.elapsed * 0.5) * 0.85;

      this.renderer.render(this.scene, this.camera);

      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.08) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.world.dispose();
    this.textures.dispose();
    this.particleGeo.dispose();
    this.arrowGeo.dispose();
    this.hexGeo.dispose();
    this.fireGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
