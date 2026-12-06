// City View — the vapor music piano roll in three.js.
//
// Pitch runs across the street, time runs toward the viewer, and every note
// stands as tall as it is loud. Towers line both sides and drift past on their
// own slower clock, so the street always has traffic even in silence.
//
// mount(canvas, opts) returns { load(track), setBoost(n), dispose() }.

// three ships beside the scene (MIT, three@0.169.0); the CDN is only a fallback.
const THREE_URLS = ["/vapor/three.module.js", "https://esm.sh/three@0.169.0"];

const LANE_W = 0.62;
const LO = 31, HI = 84;
const CENTER = (LO + HI) / 2;
const SPEED = 11;
const NEAR = 11, FAR = -54;
const CAM_Y = 9.6, CAM_Z = 21;
const MAX_NOTES = 5200;
const TOWERS = 150;
const SPAN = 340;

const laneX = (p) => (p - CENTER) * LANE_W;

function canvasTexture(THREE, w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roadTexture(THREE) {
  const t = canvasTexture(THREE, 64, 512, (g, w, h) => {
    g.fillStyle = "#05050c";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(120,110,200,.10)";
    g.fillRect(w * 0.5 - 1, 0, 2, h);
    for (let i = 0; i < h; i += 64) {
      g.fillStyle = "rgba(150,140,230,.07)";
      g.fillRect(0, i, w, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 26);
  return t;
}

function windowTexture(THREE, seed, density) {
  const t = canvasTexture(THREE, 128, 256, (g, w, h) => {
    g.fillStyle = "#08060f";
    g.fillRect(0, 0, w, h);
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const cols = 6, rows = 26;
    const cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (rnd() > density) continue;
        const roll = rnd();
        g.fillStyle = roll > 0.94 ? "#ff8fe0" : roll > 0.86 ? "#7fe8ff" : "#c9c6ee";
        g.globalAlpha = 0.35 + rnd() * 0.6;
        g.fillRect(x * cw + cw * 0.22, y * ch + ch * 0.24, cw * 0.5, ch * 0.42);
      }
    }
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function horizonTexture(THREE) {
  return canvasTexture(THREE, 8, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "rgba(60,20,90,0)");
    grd.addColorStop(0.55, "rgba(150,50,170,0.22)");
    grd.addColorStop(0.86, "rgba(255,110,190,0.5)");
    grd.addColorStop(1, "rgba(90,60,160,0.12)");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

export async function mount(canvas, opts = {}) {
  const getTime = opts.getTime || (() => 0);
  const getPlaying = opts.getPlaying || (() => false);

  let THREE = null;
  for (const u of THREE_URLS) {
    try { THREE = await import(/* @vite-ignore */ u); break; } catch (e) { /* try the next one */ }
  }
  if (!THREE) throw new Error("three.js could not load");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x04030a, 1);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x140020, 1.25));
  const keyLight = new THREE.DirectionalLight(0xffd9f2, 1.05);
  keyLight.position.set(-7, 16, 10);
  scene.add(keyLight);
  scene.fog = new THREE.Fog(0x0a0618, 90, 540);
  const fogRef = scene.fog;

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 620);
  camera.position.set(0, CAM_Y, CAM_Z);
  camera.lookAt(0, 0.6, -26);

  // ---- horizon haze ------------------------------------------------------
  const horizon = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 150),
    new THREE.MeshBasicMaterial({
      map: horizonTexture(THREE),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  horizon.position.set(0, 46, -250);
  scene.add(horizon);

  // ---- the street --------------------------------------------------------
  const roadTex = roadTexture(THREE);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 520),
    new THREE.MeshBasicMaterial({ map: roadTex, toneMapped: false }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -200);
  scene.add(road);

  // the bright line every note crosses — this is "now"
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xff5fd0, transparent: true, opacity: 0.75, toneMapped: false,
  });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(36, 0.5), lineMat);
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.06, 0.5);
  scene.add(line);

  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xff5fd0, transparent: true, opacity: 0.16, toneMapped: false,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(30, 5), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.04, -3.5);
  scene.add(glow);

  // ---- the roll: their flat bars, lying on the same street ---------------
  const bars = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.96 }),
    MAX_NOTES,
  );
  bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bars.frustumCulled = false;
  scene.add(bars);

  // keyboard across the near edge: the line a note has to cross to sound
  const KEY_P = [];
  for (let kp = LO; kp <= HI; kp++) KEY_P.push(kp);
  const keyboard = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    KEY_P.length,
  );
  {
    const kd = new THREE.Object3D();
    const kc = new THREE.Color();
    const BLACKKEY = new Set([1, 3, 6, 8, 10]);
    KEY_P.forEach((kpp, i) => {
      const isBlack = BLACKKEY.has(((kpp % 12) + 12) % 12);
      kd.position.set((kpp - CENTER) * LANE_W, 0.06, isBlack ? 1.05 : 1.3);
      kd.scale.set(LANE_W * 0.9, 0.12, isBlack ? 0.62 : 1.15);
      kd.updateMatrix();
      keyboard.setMatrixAt(i, kd.matrix);
      keyboard.setColorAt(i, kc.setHex(isBlack ? 0x201a30 : 0xb4adcf));
    });
  }
  keyboard.frustumCulled = false;
  scene.add(keyboard);


  // ---- notes -------------------------------------------------------------
  const notes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({}),
    MAX_NOTES,
  );
  notes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  notes.frustumCulled = false;
  scene.add(notes);

  // a lit line along the top of every note: the roof light of each little building
  const noteTops = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.9 }),
    MAX_NOTES,
  );
  noteTops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  noteTops.frustumCulled = false;
  scene.add(noteTops);

  // ---- the city ----------------------------------------------------------
  const texA = windowTexture(THREE, 11, 0.16);
  const texB = windowTexture(THREE, 4242, 0.26);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const half = Math.ceil(TOWERS / 2);
  const towerA = new THREE.InstancedMesh(boxGeo, new THREE.MeshBasicMaterial({ map: texA, toneMapped: false }), half);
  const towerB = new THREE.InstancedMesh(boxGeo, new THREE.MeshBasicMaterial({ map: texB, toneMapped: false }), half);
  const crowns = new THREE.InstancedMesh(
    boxGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.9 }), TOWERS,
  );
  const spires = new THREE.InstancedMesh(
    boxGeo, new THREE.MeshBasicMaterial({ color: 0xff8fe0, toneMapped: false, transparent: true, opacity: 0.8 }), TOWERS,
  );
  for (const m of [towerA, towerB, crowns, spires]) { m.frustumCulled = false; scene.add(m); }

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // far skyline: static, unfogged silhouettes that close the vanishing point
  const FAR_N = 54;
  const farline = new THREE.InstancedMesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0x241a3d, toneMapped: false }), FAR_N);
  farline.frustumCulled = false;
  const lights = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0x7d63d8, toneMapped: false, transparent: true, opacity: 0.26 }),
    FAR_N,
  );
  lights.frustumCulled = false;
  {
    const dummy0 = new THREE.Object3D();
    for (let i = 0; i < FAR_N; i++) {
      const x = -190 + (i / (FAR_N - 1)) * 380 + (rnd() - 0.5) * 5;
      const w = 8 + rnd() * 16;
      const h = 26 + Math.pow(rnd(), 1.7) * 120;
      const z = -320 - rnd() * 60;
      dummy0.position.set(x, h / 2, z);
      dummy0.scale.set(w, h, w * 0.8);
      dummy0.updateMatrix();
      farline.setMatrixAt(i, dummy0.matrix);
      dummy0.position.set(x, h, z);
      dummy0.scale.set(w * 0.9, 0.9, w * 0.7);
      dummy0.updateMatrix();
      lights.setMatrixAt(i, dummy0.matrix);
    }
  }
  scene.add(farline, lights);

  const city = [];
  for (let i = 0; i < TOWERS; i++) {
    const side = i % 2 ? 1 : -1;
    const row = i % 3;
    const near = row === 0;
    const w = near ? 2.4 + rnd() * 3.2 : row === 1 ? 4 + rnd() * 6 : 7 + rnd() * 11;
    const d = near ? 2.2 + rnd() * 2.6 : 3 + rnd() * 6;
    let h = near ? 7 + rnd() * 22 : row === 1 ? 16 + rnd() * 46 : 24 + rnd() * 74;
    if (rnd() > 0.88) h *= 1.5;
    const x = side * (near ? 18 + rnd() * 5 : row === 1 ? 32 + rnd() * 11 : 55 + rnd() * 34);
    city.push({
      x, w, d, h: Math.min(h, 120),
      z: -SPAN + (i / TOWERS) * SPAN + rnd() * 7,
      variant: i % 2,
      hue: rnd() > 0.55 ? 0xff5fd0 : rnd() > 0.4 ? 0x76e0ff : 0xb18cff,
      crownW: 0.55 + rnd() * 0.7,
      crownH: 0.5 + rnd() * 1.6,
      spire: rnd() > 0.72,
    });
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // ---- state -------------------------------------------------------------
  let palette = [];
  let current = null;
  let boost = 1;
  let overlay = false;
  let disposed = false;
  let raf = 0;
  let drift = 0;
  let lastWall = performance.now() / 1000;
  let yaw = 0;
  let pitch = 0.17;
  let orbitR = 44;
  let dragging = false;
  let lastDrag = 0;
  let px = 0;
  let py = 0;
  const tgt = new THREE.Vector3(0, 1.2, -22);

  function load(track) {
    palette = (track.parts || []).map((p, i) => new THREE.Color(
      p.color || ["#8fd3ff", "#ff9fe0", "#a8ffcf", "#ffd79f", "#c9a8ff", "#ff8f8f"][i % 6],
    ));
    const items = [];
    (track.parts || []).forEach((p, pi) => {
      for (const [t, pitch, dur, vel] of p.notes || []) items.push({ t, pitch, dur, vel, c: pi });
    });
    items.sort((a, b) => a.t - b.t);
    track.items = items.slice(0, MAX_NOTES);
    for (let i = 0; i < track.items.length; i++) {
      notes.setColorAt(i, palette[track.items[i].c] || tint.setHex(0x8fd3ff));
    }
    if (notes.instanceColor) notes.instanceColor.needsUpdate = true;
    notes.count = 0;
    current = track;
    // open with music already on the street rather than on a silent intro
    drift = (track.items[0] ? track.items[0].t : 0) + 2;
    return track.items.length;
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const narrow = w / h < 1;
    camera.fov = narrow ? 66 : 58;
    orbitR = narrow ? 54 : 44;
    camera.updateProjectionMatrix();
  }

  function frame() {
    if (disposed) return;
    const wall = performance.now() / 1000;
    const dt = Math.min(0.12, wall - lastWall);
    lastWall = wall;

    const playing = getPlaying();
    // when the audio is stopped the street keeps moving, slowly, so the city
    // is never a still frame
    if (playing) drift = getTime();
    else drift += dt * 0.9;
    const dur = (current && current.duration) || 60;
    const now = playing ? drift : drift % Math.max(12, dur - 2);

    // camera: drag to swing, like the roll it frames
    if (!dragging && wall - lastDrag > 8) {
      yaw += Math.sin(wall * 0.06) * 0.0005;
      pitch += (0.17 - pitch) * 0.004;
    }
    const cp = Math.cos(pitch);
    camera.position.set(
      tgt.x + Math.sin(yaw) * cp * orbitR,
      tgt.y + Math.sin(pitch) * orbitR,
      tgt.z + Math.cos(yaw) * cp * orbitR,
    );
    camera.lookAt(tgt);

    roadTex.offset.y = -((now * SPEED) / 26) % 1;

    const bpm = (current && current.bpm) || 90;
    const beat = (now * bpm) / 60;
    const pulse = playing ? Math.pow(1 - (beat % 1), 3) : 0;
    glowMat.opacity = 0.05 + pulse * 0.1;
    lineMat.opacity = 0.5 + pulse * 0.45;

    if (current) {
      const items = current.items;
      let n = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const z = (now - it.t) * SPEED;
        if (z < FAR || z > NEAR) continue;
        const h = (0.45 + it.vel * 3.4) * boost;
        const len = Math.min(3.4, Math.max(0.34, it.dur * SPEED * 0.72));
        dummy.position.set(laneX(it.pitch), h / 2, z);
        dummy.scale.set(LANE_W * 0.84, h, len);
        dummy.updateMatrix();
        notes.setMatrixAt(n, dummy.matrix);
        dummy.position.set(laneX(it.pitch), h + 0.045, z);
        dummy.scale.set(LANE_W * 0.96, 0.09, len * 1.02);
        dummy.updateMatrix();
        noteTops.setMatrixAt(n, dummy.matrix);
        noteTops.setColorAt(n, tint.setHex(0xffffff).multiplyScalar(0.75).lerp(palette[it.c] || tint, 0.45));
        // the roll: the same note, flat on the street
        dummy.position.set(laneX(it.pitch), 0.035, z);
        dummy.scale.set(LANE_W * 0.84, 0.07, len);
        dummy.updateMatrix();
        bars.setMatrixAt(n, dummy.matrix);
        bars.setColorAt(n, tint.copy(palette[it.c] || tint).multiplyScalar(0.85));
        n++;
        if (n >= MAX_NOTES) break;
      }
      notes.count = n;
      notes.instanceMatrix.needsUpdate = true;
      noteTops.count = n;
      noteTops.instanceMatrix.needsUpdate = true;
      bars.count = n;
      bars.instanceMatrix.needsUpdate = true;
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
      if (noteTops.instanceColor) noteTops.instanceColor.needsUpdate = true;
    }

    // towers drift on their own slower clock
    const shift = (wall * 3.4) % SPAN;
    let a = 0, b = 0, sp = 0;
    for (let i = 0; i < city.length; i++) {
      const t = city[i];
      let z = t.z + shift;
      if (z > 18) z -= SPAN;
      dummy.position.set(t.x, t.h / 2, z);
      dummy.scale.set(t.w, t.h, t.d);
      dummy.updateMatrix();
      if (t.variant) towerB.setMatrixAt(b++, dummy.matrix);
      else towerA.setMatrixAt(a++, dummy.matrix);

      const top = t.h + t.crownH / 2;
      dummy.position.set(t.x, top, z);
      dummy.scale.set(t.w * t.crownW, t.crownH, t.d * t.crownW);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      if (t.spire) {
        dummy.position.set(t.x, t.h + t.crownH + t.h * 0.09, z);
        dummy.scale.set(t.w * 0.07, t.h * 0.18, t.d * 0.07);
        dummy.updateMatrix();
        spires.setMatrixAt(sp, dummy.matrix);
        sp++;
      }

      const fade = Math.min(1, Math.max(0.12, (30 - z) / 46));
      tint.setHex(t.hue).multiplyScalar(fade);
      crowns.setColorAt(i, tint);
    }
    towerA.count = a;
    towerB.count = b;
    spires.count = sp;
    spires.instanceMatrix.needsUpdate = true;
    towerA.instanceMatrix.needsUpdate = true;
    towerB.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  let drag = null;
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";
  const onDown = (e) => {
    dragging = true;
    drag = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    canvas.style.cursor = "grabbing";
  };
  const onMove = (e) => {
    if (!drag) return;
    yaw -= (e.clientX - drag.x) * 0.006;
    pitch = Math.min(0.62, Math.max(0.03, pitch + (e.clientY - drag.y) * 0.0035));
    drag = { x: e.clientX, y: e.clientY };
    lastDrag = performance.now() / 1000;
  };
  const onUp = (e) => {
    drag = null;
    dragging = false;
    canvas.style.cursor = "grab";
    try { if (e && e.pointerId != null) canvas.releasePointerCapture(e.pointerId); } catch {}
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  resize();
  window.addEventListener("resize", resize);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  raf = requestAnimationFrame(frame);

  // overlay mode: the sky/road/street line step aside so an embedded vapor.town
  // roll can show through underneath the towers and notes.
  function setOverlay(on) {
    overlay = !!on;
    for (const m of [horizon, road, line, glow, farline, lights]) m.visible = !overlay;
    scene.fog = overlay ? null : fogRef;
    renderer.setClearAlpha(overlay ? 0 : 1);
  }

  return {
    load,
    setOverlay,
    setBoost(n) { boost = n; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
