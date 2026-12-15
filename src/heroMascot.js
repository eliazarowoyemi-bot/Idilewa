import * as THREE from 'three';
import { gsap } from 'gsap';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles() {
  if (document.getElementById('hero-mascot-style')) return;
  const style = document.createElement('style');
  style.id = 'hero-mascot-style';
  style.textContent = `
    #home .art { position: relative; overflow: hidden; min-height: 260px; }
    .heroMascotCanvas { width: 100%; height: 260px; display: block; }
    @media (max-width: 600px) { .heroMascotCanvas { height: 200px; } }
  `;
  document.head.appendChild(style);
}

function makeRing() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.35, metalness: 0.25 });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.22, 32, 64), m));
  return g;
}

function makeTriangleGlasses() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.05);
  shape.lineTo(-1.0, -0.85);
  shape.lineTo(1.0, -0.85);
  shape.closePath();
  const tri = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06 }),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 })
  );
  tri.position.z = -0.14;
  g.add(tri);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.25, metalness: 0.7 });
  const lensGeo = new THREE.TorusGeometry(0.2, 0.035, 12, 24);
  const left = new THREE.Mesh(lensGeo, lensMat);
  left.position.set(-0.34, 0.18, 0.22);
  g.add(left);
  const right = new THREE.Mesh(lensGeo, lensMat);
  right.position.set(0.34, 0.18, 0.22);
  g.add(right);
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 8), lensMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.18, 0.22);
  g.add(bridge);
  return g;
}

function makeBeret() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 32, 32),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.55 })
  );
  g.add(body);
  const beret = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.15, 0.22, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 })
  );
  beret.position.y = 0.72;
  beret.scale.x = 1.05;
  g.add(beret);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 })
  );
  knob.position.set(0.42, 0.88, 0);
  g.add(knob);
  return g;
}

function makeHeart() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.5);
  shape.bezierCurveTo(0, 1.0, -1.0, 1.0, -1.0, 0.3);
  shape.bezierCurveTo(-1.0, -0.5, 0, -1.0, 0, -1.5);
  shape.bezierCurveTo(0, -1.0, 1.0, -0.5, 1.0, 0.3);
  shape.bezierCurveTo(1.0, 1.0, 0, 1.0, 0, 0.5);
  const heart = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07 }),
    new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.45 })
  );
  heart.position.z = -0.175;
  heart.scale.set(0.62, 0.62, 0.62);
  g.add(heart);
  return g;
}

function makeFrog() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.82, 32, 32),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 })
  );
  g.add(body);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.3 });
  for (const x of [-0.32, 0.32]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), eyeMat);
    eye.position.set(x, 0.52, 0.58);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), pupilMat);
    pupil.position.set(x, 0.52, 0.72);
    g.add(pupil);
  }
  const bowMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
  const bowLeft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), bowMat);
  bowLeft.rotation.z = Math.PI / 2;
  bowLeft.position.set(-0.2, -0.52, 0.68);
  g.add(bowLeft);
  const bowRight = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), bowMat);
  bowRight.rotation.z = -Math.PI / 2;
  bowRight.position.set(0.2, -0.52, 0.68);
  g.add(bowRight);
  const bowCenter = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), bowMat);
  bowCenter.position.set(0, -0.52, 0.68);
  g.add(bowCenter);
  return g;
}

function init() {
  const art = document.querySelector('#home .art');
  if (!art) return;
  injectStyles();
  art.innerHTML = '<canvas class="heroMascotCanvas" aria-hidden="true"></canvas><div class="artCaption">Discover <strong>African languages</strong> together</div>';
  const canvas = art.querySelector('.heroMascotCanvas');

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 0, 5);

  const ambient = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambient);
  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(3, 4, 5);
  scene.add(dir);
  const point = new THREE.PointLight(0xb08968, 0.5, 20);
  point.position.set(-3, -2, 4);
  scene.add(point);

  const characters = [makeRing(), makeTriangleGlasses(), makeBeret(), makeHeart(), makeFrog()];
  characters.forEach((c) => {
    c.scale.set(0, 0, 0);
    scene.add(c);
  });

  const dots = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const d = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 12, 12),
      new THREE.MeshStandardMaterial({ color: i % 2 ? 0xb08968 : 0x1b4332, roughness: 0.4 })
    );
    d.position.set(Math.cos(a) * 2.6, Math.sin(a) * 2.6, -1);
    dots.add(d);
  }
  scene.add(dots);

  function resize() {
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 260;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    dots.rotation.z = t * 0.25;
    characters.forEach((c) => {
      if (c.scale.x > 0.01) {
        c.rotation.y += 0.005;
      }
    });
    renderer.render(scene, camera);
  }

  if (!reducedMotion) {
    const slot = 2.4;
    const tl = gsap.timeline({ repeat: -1 });
    characters.forEach((c, i) => {
      const start = i * slot;
      tl.to(c.scale, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'elastic.out(1, 0.55)' }, start);
      tl.to(c.rotation, { y: Math.PI * 2, duration: slot, ease: 'none' }, start);
      tl.to(c.scale, { x: 1.25, y: 0.22, z: 1.25, duration: 0.22, ease: 'power2.in' }, start + 1.7);
      tl.to(c.scale, { x: 0, y: 0, z: 0, duration: 0.22, ease: 'power2.in' }, start + 1.92);
    });
  } else {
    characters[0].scale.set(1, 1, 1);
  }

  animate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
