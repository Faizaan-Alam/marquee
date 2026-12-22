import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import gsap from "gsap";
import { fontString, layoutWords, measureFont, measureWord, MEASURE_PX, ROW_BREAK, type FontMetrics, type Layout } from "./layout";

// A cinema marquee in Three.js: a crest that reads "Now showing", a beveled painted
// frame with a gold trim line, socketed bulbs, and a backlit letterboard with rails
// across the whole face. Renders only when something changes.
// Owned by components/SignStage.tsx; everything here is client-only.

export type SignState = "idle" | "loading" | "lit";
export type FallbackReason = "context-lost" | "slow" | "error" | "reduced-motion";

type Palette = {
  frame: THREE.Color;
  edge: THREE.Color;
  trim: THREE.Color;
  face: THREE.Color;
  faceDim: THREE.Color;
  ink: string;
  rail: THREE.Color;
  bulb: THREE.Color;
  bulbCss: string;
  bulbOff: THREE.Color;
};

type Tile = { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; texture: THREE.CanvasTexture };

const SIGN_W = 10;
const DEPTH = 0.55;
const BASE_TILT_Y = -0.05;
const BASE_TILT_X = -0.06; // top leans back a touch: seen from the street
const POINTER_TILT = 0.055;
const FOV = 26;

function cssColor(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  return styles.getPropertyValue(name).trim() || fallback;
}

/** Turns #rrggbbaa into a solid colour by mixing it onto a background. */
function flatten(hex: string, onto: THREE.Color): THREE.Color {
  const m = hex.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return onto.clone();
  const c = new THREE.Color(`#${m[1]}`);
  const a = m[2] ? parseInt(m[2], 16) / 255 : 1;
  return onto.clone().lerp(c, a);
}

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const face = new THREE.Color(cssColor(s, "--mq-face", "#f7efd9"));
  const bulbCss = cssColor(s, "--mq-bulb", "#ffd27a");
  return {
    frame: new THREE.Color(cssColor(s, "--mq-frame", "#b51f34")),
    edge: new THREE.Color(cssColor(s, "--mq-frame-edge", "#6f1020")),
    trim: new THREE.Color(cssColor(s, "--mq-trim", "#d9a441")),
    face,
    faceDim: new THREE.Color(cssColor(s, "--mq-face-dim", "#8d8673")),
    ink: cssColor(s, "--mq-ink", "#17151c"),
    // Rails need more contrast in 3D than the flat sign's hairline.
    rail: flatten(cssColor(s, "--mq-rail", "#17151c26"), face).lerp(new THREE.Color(cssColor(s, "--mq-ink", "#17151c")), 0.3),
    bulb: new THREE.Color(bulbCss),
    bulbCss,
    bulbOff: new THREE.Color(cssColor(s, "--mq-bulb-off", "#4a3c25")),
  };
}

/** Rounded rectangle centred on the origin. */
function roundedRect<T extends THREE.Path>(w: number, h: number, r: number, path: T): T {
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return path;
}

function extrude(shape: THREE.Shape, depth: number, bevel: number) {
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
    curveSegments: 10,
  });
}

/** A rounded ring (outer minus inner), extruded with a soft bevel. */
function ringGeometry(ow: number, oh: number, iw: number, ih: number, r: number, depth: number, bevel: number) {
  const shape = roundedRect(ow, oh, r, new THREE.Shape());
  shape.holes.push(roundedRect(iw, ih, Math.max(0.02, r * 0.5), new THREE.Path()));
  return extrude(shape, depth, bevel);
}

function slabGeometry(w: number, h: number, r: number, depth: number, bevel: number) {
  return extrude(roundedRect(w, h, r, new THREE.Shape()), depth, bevel);
}

function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SignEngine {
  onFallback: ((reason: FallbackReason) => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  private envTexture: THREE.Texture;
  private sign = new THREE.Group();
  private structure = new THREE.Group();
  private tilesGroup = new THREE.Group();
  private railsGroup = new THREE.Group();
  private palette: Palette;
  private measureCtx: CanvasRenderingContext2D;
  private metrics: FontMetrics;

  private signH = 4;
  private crestH = 0.9;
  private faceW = 8;
  private faceH = 3;
  private faceZ = 0;

  private frameMat = new THREE.MeshStandardMaterial({ metalness: 0.45, roughness: 0.3 });
  private edgeMat = new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.6 });
  private trimMat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.28 });
  private socketMat = new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.35 });
  private railMat = new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.45 });
  private faceMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private crestTextMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  private faceTex: THREE.CanvasTexture | null = null;
  private crestTex: THREE.CanvasTexture | null = null;

  private tileGeo = new THREE.PlaneGeometry(1, 1);
  private bulbGeo = new THREE.SphereGeometry(1, 14, 10);
  private socketGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
  private haloGeo = new THREE.PlaneGeometry(1, 1);
  private haloTex = haloTexture();
  private bulbs: THREE.InstancedMesh | null = null;
  private halos: THREE.InstancedMesh | null = null;
  private bulbCount = 0;

  private tiles: Tile[] = [];
  private leaving = new Set<Tile>();
  private title = "";
  private header = "Now showing";
  private variant: "song" | "film" = "film";
  private state: SignState = "idle";
  private brightness = { v: 1 };
  private chasePhase = 0;
  private chaseTimer: ReturnType<typeof setInterval> | null = null;
  private swapTl: gsap.core.Timeline | null = null;

  private tilt = { x: 0, y: 0 };
  private tiltTarget = { x: 0, y: 0 };
  private busyUntil = 0;
  private rafId = 0;
  private visible = true;
  private disposed = false;
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private streak = 0;

  private resizeObs: ResizeObserver;
  private interObs: IntersectionObserver;
  private themeObs: MutationObserver;

  constructor(
    private host: HTMLElement,
    private fontFamily: string,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    // Neutral keeps the theme's reds red; ACES pushed them to pink.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);
    canvas.addEventListener("webglcontextlost", this.onContextLost, false);

    // Soft studio reflections so the painted metal and gold trim catch light.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.32;

    const mc = document.createElement("canvas").getContext("2d");
    if (!mc) throw new Error("no 2d context");
    this.measureCtx = mc;
    this.metrics = measureFont(mc, fontFamily);
    this.palette = readPalette();

    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(-5, 7, 9);
    this.scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

    this.sign.add(this.structure, this.railsGroup, this.tilesGroup);
    this.scene.add(this.sign);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.interObs = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.kick();
    });
    this.interObs.observe(host);
    this.themeObs = new MutationObserver(() => this.applyTheme());
    this.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", this.onVisibility);
    host.addEventListener("pointermove", this.onPointer);
    host.addEventListener("pointerleave", this.onPointerLeave);

    this.resize();
  }

  // ---------- public ----------

  setTitle(title: string, animate = true) {
    if (title === this.title && this.tiles.length) return;
    this.title = title;
    this.swapTo(title, animate);
  }

  /** Song signs use the theme's neon trim; film signs use warm brass. */
  setVariant(variant: "song" | "film") {
    if (variant === this.variant) return;
    this.variant = variant;
    this.applyTheme(false);
    this.drawCrestText();
  }

  setHeader(text: string) {
    if (text === this.header) return;
    this.header = text;
    this.drawCrestText();
    this.kick();
  }

  setState(state: SignState) {
    const prev = this.state;
    this.state = state;
    if (state === "loading") {
      this.startChase();
      gsap.to(this.brightness, { v: 0.7, duration: 0.3, overwrite: true, onUpdate: () => this.applyBrightness() });
      this.busy(0.35);
      return;
    }
    this.stopChase();
    this.setBulbs(() => true);
    gsap.killTweensOf(this.brightness);
    if (prev === "loading" && state === "lit") {
      // Success: the board flares a touch past full, then settles.
      gsap
        .timeline({ onUpdate: () => this.applyBrightness() })
        .fromTo(this.brightness, { v: 0.6 }, { v: 1.1, duration: 0.4, ease: "power2.out" })
        .to(this.brightness, { v: 1, duration: 0.35, ease: "power1.inOut" });
      this.busy(0.85);
    } else {
      gsap.to(this.brightness, { v: 1, duration: 0.3, onUpdate: () => this.applyBrightness() });
      this.busy(0.35);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.stopChase();
    this.swapTl?.kill();
    gsap.killTweensOf(this.brightness);
    this.resizeObs.disconnect();
    this.interObs.disconnect();
    this.themeObs.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.host.removeEventListener("pointermove", this.onPointer);
    this.host.removeEventListener("pointerleave", this.onPointerLeave);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);

    for (const t of [...this.tiles, ...this.leaving]) this.disposeTile(t);
    this.tiles = [];
    this.leaving.clear();
    this.clearRails();
    this.clearStructure();
    for (const m of [this.frameMat, this.edgeMat, this.trimMat, this.socketMat, this.railMat, this.faceMat, this.crestTextMat]) m.dispose();
    for (const g of [this.tileGeo, this.bulbGeo, this.socketGeo, this.haloGeo]) g.dispose();
    this.faceTex?.dispose();
    this.crestTex?.dispose();
    this.haloTex.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** For tests: live GPU resource counts. */
  stats() {
    return { ...this.renderer.info.memory, tiles: this.tiles.length, leaving: this.leaving.size };
  }

  // ---------- building ----------

  private resize() {
    if (this.disposed) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;

    // Whole sign (crest included) fills the box the flat sign laid out.
    const totalH = Math.max(2, (SIGN_W / aspect) * 0.96);
    const crestH = THREE.MathUtils.clamp(totalH * 0.19, 0.6, 1.25);
    const newSignH = Math.max(1.5, totalH - crestH * 0.62);
    const rebuild = Math.abs(newSignH - this.signH) > 0.01 || !this.bulbs;
    this.signH = newSignH;
    this.crestH = crestH;

    const halfFov = THREE.MathUtils.degToRad(FOV / 2);
    const distForH = totalH / 2 / Math.tan(halfFov);
    const distForW = SIGN_W / 2 / (Math.tan(halfFov) * aspect);
    // Margin covers the lean plus the largest pointer tilt.
    const dist = Math.max(distForH, distForW) * 1.04 + DEPTH;
    this.camera.position.set(0, 0, dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    // Centre crest + body in the box.
    this.sign.position.y = -(crestH * 0.62) / 2;

    if (rebuild) {
      this.buildStructure();
      if (this.title) this.swapTo(this.title, false);
    }
    this.kick();
  }

  private clearStructure() {
    for (const child of [...this.structure.children]) {
      this.structure.remove(child);
      if (child instanceof THREE.InstancedMesh) {
        if (child.material !== this.socketMat) (child.material as THREE.Material).dispose();
        child.dispose();
      } else if (child instanceof THREE.Mesh && child.geometry !== this.tileGeo) {
        child.geometry.dispose();
      }
    }
    this.bulbs = this.halos = null;
  }

  private buildStructure() {
    this.clearStructure();
    const W = SIGN_W;
    const H = this.signH;
    const band = Math.min(0.62, H * 0.15); // frame band holding the bulbs
    const trimW = band * 0.08;
    const radius = band * 0.55;
    const bevel = band * 0.12;
    this.faceW = W - band * 2 - trimW * 2;
    this.faceH = H - band * 2 - trimW * 2;
    this.faceZ = 0.02;
    const frameDepth = DEPTH * 0.5;

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number, y = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, y, z);
      this.structure.add(m);
      return m;
    };

    // Cabinet: the box the light lives in.
    add(slabGeometry(W - bevel, H - bevel, radius, DEPTH, 0), this.edgeMat, -DEPTH);

    // Backlit face.
    add(new THREE.PlaneGeometry(this.faceW, this.faceH), this.faceMat, this.faceZ);
    this.drawFace();

    // Gold trim line around the face, then the painted frame.
    add(
      ringGeometry(this.faceW + trimW * 2, this.faceH + trimW * 2, this.faceW, this.faceH, trimW, frameDepth * 0.35, trimW * 0.35),
      this.trimMat,
      0,
    );
    add(
      ringGeometry(W - bevel * 2, H - bevel * 2, this.faceW + trimW * 2, this.faceH + trimW * 2, radius, frameDepth, bevel),
      this.frameMat,
      0,
    );

    // Crest on top: a painted plate with lit lettering.
    const crestW = Math.min(W * 0.46, Math.max(3.4, this.crestH * 4.4));
    const crestY = H / 2 + this.crestH * 0.32;
    const crestFront = frameDepth * 0.7 + bevel;
    add(slabGeometry(crestW, this.crestH, this.crestH * 0.3, frameDepth * 0.9, bevel), this.frameMat, -frameDepth * 0.2, crestY);
    add(slabGeometry(crestW - this.crestH * 0.22, this.crestH * 0.72, this.crestH * 0.22, 0.02, 0), this.edgeMat, crestFront, crestY);
    add(this.tileGeo, this.crestTextMat, crestFront + 0.05, crestY).scale.set(crestW - this.crestH * 0.4, this.crestH * 0.62, 1);
    this.drawCrestText();

    this.buildBulbs(W - bevel * 2, H - bevel * 2, band, frameDepth + bevel);
    this.applyTheme(false);
  }

  private buildBulbs(W: number, H: number, band: number, frontZ: number) {
    const r = band * 0.125;
    const spacing = band * 1.2;
    const pts: [number, number][] = [];
    const along = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.round(len / spacing));
      for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
    };
    const x = W / 2 - band / 2;
    const y = H / 2 - band / 2;
    along(-x, y, x, y);
    along(x, y, x, -y);
    along(x, -y, -x, -y);
    along(-x, -y, -x, y);

    this.bulbCount = pts.length;
    const bulbs = new THREE.InstancedMesh(this.bulbGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), pts.length);
    const halos = new THREE.InstancedMesh(
      this.haloGeo,
      new THREE.MeshBasicMaterial({ map: this.haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      pts.length,
    );
    const sockets = new THREE.InstancedMesh(this.socketGeo, this.socketMat, pts.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const socketQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    pts.forEach(([px, py], i) => {
      sockets.setMatrixAt(i, m.compose(v.set(px, py, frontZ + 0.02), socketQ, sc.set(r * 1.45, 0.05, r * 1.45)));
      bulbs.setMatrixAt(i, m.compose(v.set(px, py, frontZ + r * 0.55), q, sc.set(r, r, r)));
      halos.setMatrixAt(i, m.compose(v.set(px, py, frontZ + r * 1.6), q, sc.set(r * 6, r * 6, 1)));
    });
    this.structure.add(sockets, bulbs, halos);
    this.bulbs = bulbs;
    this.halos = halos;
    this.setBulbs(() => true);
  }

  /** Lightbox: warm centre, slightly dimmer edges, faint diffuser grain. */
  private drawFace() {
    const c = document.createElement("canvas");
    c.height = 256;
    c.width = Math.max(64, Math.round(256 * (this.faceW / this.faceH)));
    const g = c.getContext("2d")!;
    g.fillStyle = `#${this.palette.face.getHexString()}`;
    g.fillRect(0, 0, c.width, c.height);
    const vignette = g.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.2, c.width / 2, c.height / 2, c.width * 0.62);
    vignette.addColorStop(0, "rgba(255,255,255,0)");
    vignette.addColorStop(1, `#${this.palette.faceDim.getHexString()}`);
    g.globalAlpha = 0.14;
    g.fillStyle = vignette;
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 0.05;
    for (let i = 0; i < c.width * 6; i++) {
      g.fillStyle = Math.random() > 0.5 ? "#000" : "#fff";
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 1);
    }
    g.globalAlpha = 1;
    this.faceTex?.dispose();
    this.faceTex = new THREE.CanvasTexture(c);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceMat.map = this.faceTex;
    this.faceMat.needsUpdate = true;
  }

  private drawCrestText() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.font = fontString(70, this.fontFamily);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.letterSpacing = "8px";
    // Brass lettering with a faint glow, like a lit nameplate.
    const brass = `#${this.palette.trim.getHexString()}`;
    g.shadowColor = brass;
    g.shadowBlur = 8;
    g.fillStyle = brass;
    g.fillText(this.header.toUpperCase(), c.width / 2, c.height / 2 + 4);
    this.crestTex?.dispose();
    this.crestTex = new THREE.CanvasTexture(c);
    this.crestTex.colorSpace = THREE.SRGBColorSpace;
    this.crestTextMat.map = this.crestTex;
    this.crestTextMat.needsUpdate = true;
  }

  private setBulbs(on: (i: number) => boolean) {
    if (!this.bulbs || !this.halos) return;
    const off = new THREE.Color(0, 0, 0);
    const lit = this.palette.bulb.clone().multiplyScalar(1.1);
    const halo = this.palette.bulb.clone().multiplyScalar(0.38);
    for (let i = 0; i < this.bulbCount; i++) {
      const isOn = on(i);
      this.bulbs.setColorAt(i, isOn ? lit : this.palette.bulbOff);
      this.halos.setColorAt(i, isOn ? halo : off);
    }
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true;
    this.kick();
  }

  private applyTheme(redraw = true) {
    this.palette = readPalette();
    if (this.variant === "film") {
      const film = getComputedStyle(document.documentElement).getPropertyValue("--mq-trim-film").trim();
      if (film) this.palette.trim = new THREE.Color(film);
    }
    this.frameMat.color.copy(this.palette.frame);
    this.edgeMat.color.copy(this.palette.edge);
    this.trimMat.color.copy(this.palette.trim);
    // The trim reads as a neon tube: it gives off its own light.
    this.trimMat.emissive.copy(this.palette.trim);
    this.trimMat.emissiveIntensity = 0.4;
    this.socketMat.color.copy(this.palette.edge).lerp(new THREE.Color(0x222222), 0.5);
    this.railMat.color.copy(this.palette.rail);
    if (redraw) {
      this.drawFace();
      this.drawCrestText();
    }
    this.applyBrightness();
    this.setBulbs(this.state === "loading" ? (i) => (i + this.chasePhase) % 3 === 0 : () => true);
    if (redraw && this.title) this.swapTo(this.title, false);
    this.kick();
  }

  private applyBrightness() {
    this.faceMat.color.setScalar(Math.max(0.45, Math.min(1.12, this.brightness.v)));
    this.kick();
  }

  // ---------- word tiles ----------

  private makeTile(word: string, worldW: number, layout: Layout): Tile {
    const { metrics, size } = layout;
    const worldH = (metrics.ascent + metrics.descent) * 1.12 * size;
    const pxPerWorld = this.renderer.domElement.height / ((this.signH + this.crestH) * 1.1) || 40;
    const texH = Math.round(Math.min(200, Math.max(44, worldH * pxPerWorld * 1.2)));
    const scale = texH / ((metrics.ascent + metrics.descent) * 1.12);
    const pad = Math.ceil(texH * 0.1);
    const texW = Math.min(2048, Math.ceil((worldW / size) * scale) + pad * 2);

    const canvas = document.createElement("canvas");
    canvas.width = texW;
    canvas.height = texH;
    const ctx = canvas.getContext("2d")!;
    ctx.font = fontString(MEASURE_PX * scale, this.fontFamily);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = this.palette.ink;
    // A soft drop shadow so the letters read as tiles sitting proud of the board.
    ctx.shadowColor = "rgba(0,0,0,0.32)";
    ctx.shadowBlur = texH * 0.06;
    ctx.shadowOffsetY = texH * 0.035;
    const baseline = (texH - (metrics.ascent + metrics.descent) * scale) / 2 + metrics.ascent * scale;
    ctx.fillText(word, texW / 2, baseline);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(this.tileGeo, mat);
    mesh.scale.set((texW * worldH) / texH, worldH, 1);
    return { mesh, texture };
  }

  private disposeTile(t: Tile) {
    gsap.killTweensOf([t.mesh.position, t.mesh.rotation, t.mesh.material]);
    this.tilesGroup.remove(t.mesh);
    t.texture.dispose();
    t.mesh.material.dispose();
  }

  private clearRails() {
    const geos = new Set<THREE.BufferGeometry>();
    for (const child of [...this.railsGroup.children]) {
      this.railsGroup.remove(child);
      if (child instanceof THREE.Mesh) geos.add(child.geometry);
    }
    geos.forEach((g) => g.dispose());
  }

  /** Rails run across the whole board at the text's line pitch, like a real letterboard. */
  private buildRails(layout: Layout) {
    this.clearRails();
    const pitch = layout.lineH;
    const railH = Math.max(0.022, pitch * 0.045);
    const geo = new THREE.BoxGeometry(this.faceW * 0.97, railH, 0.025);
    const first = layout.rowY[0] - pitch * 0.44; // just under the first row of letters
    const lowest = -this.faceH / 2 + railH * 2;
    const highest = this.faceH / 2 - railH * 2;
    for (let k = Math.ceil((lowest - first) / pitch); k <= Math.floor((highest - first) / pitch); k++) {
      const rail = new THREE.Mesh(geo, this.railMat);
      rail.position.set(0, first + k * pitch, this.faceZ + 0.014);
      this.railsGroup.add(rail);
    }
  }

  private swapTo(title: string, animate: boolean) {
    // " | " separates parts of a title; on the sign each part starts its own row.
    const words = title
      .split(/\s*\|\s*/)
      .filter(Boolean)
      .flatMap((part, p) => part.split(/\s+/).filter(Boolean).map((w, i) => (p > 0 && i === 0 ? ROW_BREAK + w : w)));
    const widths = words.map((w) => measureWord(this.measureCtx, this.fontFamily, w.replace(ROW_BREAK, "")));
    const layout = layoutWords(words, widths, this.metrics, this.faceW, this.faceH);
    const restZ = this.faceZ + 0.045;

    // A killed timeline never reaches onComplete, so this swap takes over every tile
    // still on its way out, and disposes them all when it finishes.
    this.swapTl?.kill();
    this.tiles.forEach((t) => this.leaving.add(t));
    this.tiles = [];
    // Tiles that never became visible (fast clicking) go straight away.
    for (const t of this.leaving) {
      if (t.mesh.material.opacity < 0.05) {
        this.leaving.delete(t);
        this.disposeTile(t);
      }
    }
    const outgoing = [...this.leaving];

    this.buildRails(layout);

    const incoming = layout.words.map((p) => {
      const tile = this.makeTile(p.text, p.w, layout);
      tile.mesh.position.set(p.x, p.y, restZ);
      this.tilesGroup.add(tile.mesh);
      return tile;
    });
    this.tiles = incoming;

    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      outgoing.forEach((t) => {
        this.leaving.delete(t);
        this.disposeTile(t);
      });
      this.kick();
      return;
    }

    // Old tiles lift off, new ones settle onto the rails. Whole swap stays under 900ms.
    const tl = gsap.timeline({
      onComplete: () => {
        outgoing.forEach((t) => {
          this.leaving.delete(t);
          this.disposeTile(t);
        });
        this.kick();
      },
    });
    const outStagger = Math.min(0.025, 0.12 / Math.max(1, outgoing.length));
    const inStagger = Math.min(0.03, 0.16 / Math.max(1, incoming.length));
    outgoing.forEach((t, i) => {
      gsap.killTweensOf([t.mesh.position, t.mesh.rotation, t.mesh.material]);
      const at = i * outStagger;
      tl.to(t.mesh.position, { z: restZ + 0.9, y: t.mesh.position.y + 0.35, duration: 0.22, ease: "power2.in" }, at);
      tl.to(t.mesh.rotation, { x: -0.5, duration: 0.22, ease: "power2.in" }, at);
      tl.to(t.mesh.material, { opacity: 0, duration: 0.2, ease: "power1.in" }, at + 0.04);
    });
    const enterAt = outgoing.length ? 0.14 : 0;
    incoming.forEach((t, i) => {
      const at = enterAt + i * inStagger;
      const y = t.mesh.position.y;
      t.mesh.material.opacity = 0;
      tl.fromTo(t.mesh.position, { z: restZ + 1.1, y: y + 0.45 }, { z: restZ, y, duration: 0.42, ease: "power3.out" }, at);
      tl.fromTo(t.mesh.rotation, { x: -0.35 }, { x: 0, duration: 0.42, ease: "power3.out" }, at);
      tl.to(t.mesh.material, { opacity: 1, duration: 0.18, ease: "power1.out" }, at);
    });
    this.swapTl = tl;
    this.busy(tl.duration() + 0.05);
  }

  // ---------- render loop (on demand) ----------

  private busy(seconds: number) {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + seconds * 1000);
    this.kick();
  }

  private kick() {
    if (this.disposed || this.rafId) return;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.rafId = 0;
    if (this.disposed) return;
    if (!this.visible || document.hidden) {
      this.streak = 0;
      return; // resumes on the next kick when visible again
    }

    this.tilt.x += (this.tiltTarget.x - this.tilt.x) * 0.12;
    this.tilt.y += (this.tiltTarget.y - this.tilt.y) * 0.12;
    this.sign.rotation.set(BASE_TILT_X + this.tilt.x, BASE_TILT_Y + this.tilt.y, 0);
    const tilting = Math.abs(this.tiltTarget.x - this.tilt.x) + Math.abs(this.tiltTarget.y - this.tilt.y) > 0.0005;

    this.renderer.render(this.scene, this.camera);

    const animating = now < this.busyUntil || tilting || this.chaseTimer !== null;
    this.watchFrameRate(now, animating);
    if (animating) this.rafId = requestAnimationFrame(this.frame);
  };

  /** Falls back to the flat sign if animation runs well under 30fps. */
  private watchFrameRate(now: number, animating: boolean) {
    if (!animating) {
      this.streak = 0;
      this.lastFrame = 0;
      return;
    }
    if (this.lastFrame) {
      this.streak++;
      if (this.streak > 8) this.frameTimes.push(now - this.lastFrame); // skip warm-up frames
    }
    this.lastFrame = now;
    if (this.frameTimes.length >= 45) {
      const sorted = [...this.frameTimes].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      this.frameTimes = [];
      if (median > 40) this.onFallback?.("slow");
    }
  }

  private startChase() {
    if (this.chaseTimer) return;
    const tick = () => {
      this.chasePhase = (this.chasePhase + 1) % 3;
      this.setBulbs((i) => (i + this.chasePhase) % 3 === 0);
    };
    tick();
    this.chaseTimer = setInterval(tick, 150);
  }

  private stopChase() {
    if (this.chaseTimer) clearInterval(this.chaseTimer);
    this.chaseTimer = null;
  }

  // ---------- events ----------

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return; // stays still on touch and pen
    const r = this.host.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    this.tiltTarget.y = nx * POINTER_TILT;
    this.tiltTarget.x = ny * POINTER_TILT * 0.6;
    this.kick();
  };

  private onPointerLeave = () => {
    this.tiltTarget.x = this.tiltTarget.y = 0;
    this.kick();
  };

  private onVisibility = () => {
    if (!document.hidden) this.kick();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.onFallback?.("context-lost");
  };
}
