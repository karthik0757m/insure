// insure by saffron — the glass shield from ../revo (web/src/lib/heroShield.js), ported to this page.
// Same budget as revo: ~300 triangles, no post-processing, pixel ratio ≤ 1.5, loop only while on screen.
// Changes from revo: our saffron (#C2410C core under a #FF6B2C glass plate), a gold rim light, a
// translucent background so it sits on alabaster, and the pointer tilt is driven by saffron-parallax.js
// (window event 'saffron:tilt') instead of its own listener. The SVG in the host stays if WebGL fails.
import * as THREE from './vendor/three.module.min.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function shieldShape(w, h) {
  const s = new THREE.Shape();
  s.moveTo(0, h * 0.5);
  s.quadraticCurveTo(w * 0.28, h * 0.42, w * 0.5, h * 0.44);
  s.lineTo(w * 0.5, h * 0.02);
  s.quadraticCurveTo(w * 0.46, -h * 0.32, 0, -h * 0.5);
  s.quadraticCurveTo(-w * 0.46, -h * 0.32, -w * 0.5, h * 0.02);
  s.lineTo(-w * 0.5, h * 0.44);
  s.quadraticCurveTo(-w * 0.28, h * 0.42, 0, h * 0.5);
  return s;
}

function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, curveSegments: 6, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.center();
  return g;
}

export function mountShield(host) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.classList.add('has-3d');
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  camera.position.set(0, 0, 5.2);

  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#FF6B2C'), roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08,
    transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
  const outer = new THREE.Mesh(extrude(shieldShape(1.7, 2.1), 0.16, 0.06), glass);
  const core = new THREE.Mesh(
    extrude(shieldShape(0.86, 1.06), 0.22, 0.04),
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#C2410C'), roughness: 0.3, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  );
  core.position.z = 0.02;
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(outer.geometry, 28),
    new THREE.LineBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0.85 }),
  );
  const shield = new THREE.Group();
  shield.add(core, outer, edges);
  scene.add(shield);

  scene.add(new THREE.HemisphereLight(0xfff4ea, 0xe9e2d4, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(2.5, 3, 4);
  const rim = new THREE.DirectionalLight(0xfde047, 1.6);
  rim.position.set(-3, -1, -2);
  scene.add(key, rim);

  const target = { x: 0, y: 0 };
  const onTilt = e => { target.y = e.detail.x * 1.1; target.x = e.detail.y * 0.7; };
  addEventListener('saffron:tilt', onTilt);

  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  let last = performance.now(), t = 0;
  const frame = now => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;
    const k = 1 - Math.exp(-dt * 4);
    shield.rotation.x += (target.x - shield.rotation.x) * k;
    shield.rotation.y += (target.y + Math.sin(t * 0.5) * 0.18 - shield.rotation.y) * k;
    shield.position.y = Math.sin(t * 1.1) * 0.05;
    renderer.render(scene, camera);
  };

  let running = false, inView = true;
  const setRunning = on => {
    on = on && !reduce && !document.hidden;
    if (on === running) return;
    running = on;
    last = performance.now();
    renderer.setAnimationLoop(on ? frame : null);
  };
  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; setRunning(inView); });
  io.observe(host);
  const onVis = () => setRunning(inView);
  document.addEventListener('visibilitychange', onVis);
  resize();
  setRunning(true);

  return () => {
    setRunning(false); io.disconnect(); ro.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    removeEventListener('saffron:tilt', onTilt);
    shield.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    renderer.dispose(); renderer.domElement.remove(); host.classList.remove('has-3d');
  };
}

const host = document.querySelector('[data-shield]');
if (host) {
  // after the intro, so the preloader's coin has the GPU to itself
  const go = () => mountShield(host);
  if (document.body.classList.contains('is-preloading')) document.addEventListener('saffron:landing', go, { once: true });
  else go();
}
