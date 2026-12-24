// lib/particleBackground.js — dashboard/results ka three.js
// particle background, ek jagah sahi cleanup ke saath.
//
// Runtime audit M-5: dono pages par cleanup async function se return
// hota tha jo effect kabhi istemal nahi karta tha — rAF kabhi cancel
// nahi, renderer dispose nahi, page chhodne ke baad bhi loop chalta
// rehta tha. prefers-reduced-motion aur data-saver par bhi poora
// three.js (162KB gz) utarta tha. Ab:
//   - reduced-motion / Save-Data / 2g par animation shuru hi nahi
//     hoti aur three.js chunk load hi nahi hota;
//   - cleanup asal mein rAF cancel + listeners hata + dispose karta
//     hai, aur import ke beech unmount ho jaaye toh bhi kuch nahi
//     chalta (cancelled flag).

export function shouldSkipHeavyAnimation(env = {}) {
  const win = env.window ?? (typeof window !== 'undefined' ? window : null);
  const nav = env.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
  if (win && typeof win.matchMedia === 'function') {
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  }
  const connection = nav && nav.connection;
  if (connection) {
    if (connection.saveData) return true;
    if (typeof connection.effectiveType === 'string' &&
        /(^|-)2g$/.test(connection.effectiveType)) return true;
  }
  return false;
}

// canvas par background shuru karo; cleanup function return hota
// hai (effect se seedha return karne layak).
export function startParticleBackground(canvas) {
  if (!canvas || typeof window === 'undefined') return () => {};
  if (shouldSkipHeavyAnimation()) return () => {};

  let cancelled = false;
  let rafId = null;
  let renderer = null;
  let geometry = null;
  let material = null;
  let onResize = null;
  let onMouseMove = null;

  (async () => {
    let THREE;
    try {
      THREE = await import('three');
    } catch {
      return; // sajawat hai; fail ho toh page chale
    }
    if (cancelled || !canvas.isConnected) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 5;

    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
    // DPR cap: retina par full-res WebGL low-end phone ko garam karta hai.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const particlesCount = window.innerWidth < 768 ? 1200 : 2500;
    const posArray = new Float32Array(particlesCount * 3);
    const colorArray = new Float32Array(particlesCount * 3);
    const palette = [
      [0.2, 0.4, 0.8],
      [0.6, 0.2, 0.8],
      [0.2, 0.8, 0.8],
    ];
    for (let i = 0; i < particlesCount * 3; i += 3) {
      posArray[i] = (Math.random() - 0.5) * 15;
      posArray[i + 1] = (Math.random() - 0.5) * 15;
      posArray[i + 2] = (Math.random() - 0.5) * 15;
      const c = palette[Math.floor(Math.random() * 3)];
      colorArray[i] = c[0];
      colorArray[i + 1] = c[1];
      colorArray[i + 2] = c[2];
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    material = new THREE.PointsMaterial({
      size: 0.02,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
    });
    const mesh = new THREE.Points(geometry, material);
    scene.add(mesh);
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));

    let mouseX = 0;
    let mouseY = 0;
    onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    onMouseMove = (event) => {
      mouseX = (event.clientX / window.innerWidth) * 2 - 1;
      mouseY = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('mousemove', onMouseMove);

    const clock = new THREE.Clock();
    const animate = () => {
      if (cancelled) return;
      rafId = requestAnimationFrame(animate);
      // Hidden tab par GPU kaam band (rAF waise bhi rukta hai, ye
      // belt-and-braces hai embedded webview ke liye).
      if (document.hidden) return;
      const elapsed = clock.getElapsedTime();
      mesh.rotation.y = elapsed * 0.05 + mouseX * 0.3;
      mesh.rotation.x = elapsed * 0.03 + mouseY * 0.2;
      mesh.rotation.z = elapsed * 0.02;
      material.size = 0.02 + Math.sin(elapsed) * 0.005;
      renderer.render(scene, camera);
    };
    animate();
  })();

  return () => {
    cancelled = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (onResize) window.removeEventListener('resize', onResize);
    if (onMouseMove) window.removeEventListener('mousemove', onMouseMove);
    if (geometry) geometry.dispose();
    if (material) material.dispose();
    if (renderer) {
      renderer.dispose();
      if (typeof renderer.forceContextLoss === 'function') {
        renderer.forceContextLoss();
      }
    }
  };
}
