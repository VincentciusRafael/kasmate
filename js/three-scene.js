/* KasMate — Three.js scenes: 3D welcome hero + data-driven Cash Health indicator
 * Lightweight geometry, controlled lighting, visibility pausing, reduced-motion & WebGL fallbacks.
 */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  function webglAvailable() {
    if (!window.THREE) return false;
    try {
      const c = document.createElement('canvas');
      return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (_) { return false; }
  }

  function makeHeroEnv(renderer) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0A1526'); g.addColorStop(0.55, '#0B1220'); g.addColorStop(1, '#050912');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
    const glow = (x, y, r, color) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, 512, 256);
    };
    glow(105, 88, 125, 'rgba(16,185,129,0.95)');
    glow(388, 158, 140, 'rgba(59,130,246,0.85)');
    glow(270, 30, 95, 'rgba(226,232,240,0.7)');
    glow(472, 68, 80, 'rgba(20,184,166,0.55)');
    glow(40, 214, 90, 'rgba(30,64,175,0.55)');
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const target = pmrem.fromEquirectangular(tex);
    tex.dispose(); pmrem.dispose();
    return target.texture;
  }

  function sizeCanvas(canvas, renderer, camera) {
    const parent = canvas.parentElement;
    const w = Math.max(1, (parent && parent.clientWidth) || canvas.clientWidth || 640);
    const h = Math.max(1, (parent && parent.clientHeight) || canvas.clientHeight || 640);
    renderer.setSize(w, h, false);
    if (camera) {
      camera.aspect = w / h;
      camera.position.z = camera.userData.baseZ * (w / h < 0.82 ? 1.28 : 1);
      camera.updateProjectionMatrix();
    }
    return { w, h };
  }

  function eachMaterial(root, fn) {
    root.traverse((o) => {
      if (!o.material) return;
      if (Array.isArray(o.material)) o.material.forEach(fn); else fn(o.material);
    });
  }

  function disposeObject(root) {
    const geos = new Set(); const mats = new Set(); const texs = new Set();
    root.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        mats.add(m);
        ['map', 'envMap', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap'].forEach((k) => { if (m[k] && m[k].isTexture) texs.add(m[k]); });
      });
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  }

  /* ------------------------------- Welcome hero ------------------------------ */
  function mountHero(canvas) {
    if (!canvas || !webglAvailable()) return null;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (err) { console.warn('[KasMate] WebGL hero unavailable', err); return null; }
    try {
      const reducedAtStart = KM.Motion && KM.Motion.isReduced();
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.4 : 2));
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#081120');
      scene.fog = new THREE.FogExp2('#081120', 0.032);

      const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 60);
      camera.userData.baseZ = 8.9;
      camera.position.set(0, 0.1, 8.9);

      let envMap = null;
      try { envMap = makeHeroEnv(renderer); scene.environment = envMap; } catch (e) { console.warn('[KasMate] Env map skipped', e); }

      // Lights — restrained emerald & blue accents on a deep navy set
      scene.add(new THREE.AmbientLight(0x9db4d6, 0.32));
      const key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(4, 6, 5); scene.add(key);
      const emeraldLight = new THREE.PointLight(0x10B981, 2.8, 16, 2); emeraldLight.position.set(-4.2, 2.2, 3.6); scene.add(emeraldLight);
      const blueLight = new THREE.PointLight(0x3B82F6, 3.0, 16, 2); blueLight.position.set(4.4, -2.2, 2.8); scene.add(blueLight);
      const rim = new THREE.PointLight(0x93c5fd, 1.2, 12, 2); rim.position.set(0, 3.6, -3.5); scene.add(rim);

      const world = new THREE.Group(); scene.add(world);
      const coreGroup = new THREE.Group(); world.add(coreGroup);

      // Organic sculptural core
      const coreGeo = new THREE.IcosahedronGeometry(1.38, 4);
      const pos = coreGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const n = 1 + 0.035 * Math.sin(x * 2.1 + y * 1.3) * Math.cos(z * 1.7 - y * 0.8);
        pos.setXYZ(i, x * n, y * n * 1.06, z * n * 0.94);
      }
      coreGeo.computeVertexNormals();
      const coreMat = new THREE.MeshPhysicalMaterial({
        color: 0x12364a, metalness: 0.82, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.1,
        envMapIntensity: 1.35, emissive: 0x06231f, emissiveIntensity: 0.5
      });
      const core = new THREE.Mesh(coreGeo, coreMat); core.rotation.set(0.25, -0.4, 0.08); coreGroup.add(core);

      // Concentric orbital rings
      const ringMatA = new THREE.MeshPhysicalMaterial({ color: 0x10B981, metalness: 0.9, roughness: 0.2, emissive: 0x065f46, emissiveIntensity: 0.65, envMapIntensity: 1.5 });
      const ringMatB = new THREE.MeshPhysicalMaterial({ color: 0x93c5fd, metalness: 0.95, roughness: 0.16, envMapIntensity: 1.6, transparent: true, opacity: 0.78 });
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.027, 14, 180), ringMatA);
      ringA.rotation.set(1.16, 0.05, 0.38); world.add(ringA);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.012, 12, 160), ringMatB);
      ringB.rotation.set(-0.92, 0.44, -0.18); world.add(ringB);
      const ringC = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.008, 8, 180), new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.32 }));
      ringC.rotation.set(1.42, -0.32, 0.12); world.add(ringC);

      // Orbiting forms
      const orbit = new THREE.Group(); world.add(orbit);
      const gemMat = new THREE.MeshPhysicalMaterial({ color: 0x10B981, metalness: 0.35, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x047857, emissiveIntensity: 0.5, envMapIntensity: 1.6 });
      const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), gemMat); gem.position.set(1.86, 0.86, 0.35); orbit.add(gem);
      const gemGeoOuter = new THREE.IcosahedronGeometry(0.32, 1);
      const blueMat = new THREE.MeshPhysicalMaterial({ color: 0x3B82F6, metalness: 0.55, roughness: 0.14, clearcoat: 1, emissive: 0x1d4ed8, emissiveIntensity: 0.42, envMapIntensity: 1.5 });
      const blueGem = new THREE.Mesh(gemGeoOuter, blueMat); blueGem.scale.setScalar(0.62); blueGem.position.set(-1.72, -1.06, 0.48); orbit.add(blueGem);

      // Minimal coin stack — quiet financial cue, not decoration overload
      const coinStack = new THREE.Group();
      const coinMats = [
        new THREE.MeshPhysicalMaterial({ color: 0x1c8f77, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.5 }),
        new THREE.MeshPhysicalMaterial({ color: 0xbfd3e6, metalness: 0.95, roughness: 0.18, envMapIntensity: 1.7 })
      ];
      for (let i = 0; i < 4; i++) {
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.075, 48), coinMats[i % 2]);
        coin.position.y = i * 0.095; coin.rotation.y = i * 0.24; coinStack.add(coin);
      }
      coinStack.position.set(-1.56, 1.28, 0.25); coinStack.rotation.set(0.42, 0.1, -0.28); world.add(coinStack);

      // Smooth pebble
      const pebble = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 36, 24),
        new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, metalness: 0.72, roughness: 0.2, clearcoat: 0.9, envMapIntensity: 1.4 })
      );
      pebble.scale.set(1.25, 0.82, 0.95); pebble.position.set(1.42, -1.46, 0.62); world.add(pebble);

      // A few fine orbiting points (limited count)
      const dotGeo = new THREE.BufferGeometry();
      const dotPositions = [];
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2; const r = 2.3 + (i % 3) * 0.22;
        dotPositions.push(Math.cos(a) * r, Math.sin(a) * r * 0.42, Math.sin(a * 1.7) * 0.9);
      }
      dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(dotPositions, 3));
      const dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ color: 0xa7f3d0, size: 0.028, transparent: true, opacity: 0.55, sizeAttenuation: true }));
      dots.rotation.set(0.55, 0.2, 0.3); world.add(dots);

      let reduced = reducedAtStart;
      let paused = document.hidden;
      let raf = 0; let disposed = false; let visible = true;
      const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
      const started = performance.now();

      const onPointer = (e) => {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) return;
        mouse.tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
        mouse.ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
      };
      const onLeave = () => { mouse.tx = 0; mouse.ty = 0; };

      const drawFrame = (now) => {
        const t = (now - started) / 1000;
        mouse.x += (mouse.tx - mouse.x) * 0.045;
        mouse.y += (mouse.ty - mouse.y) * 0.045;
        world.rotation.y = 0.06 + t * 0.055 + mouse.x * 0.16;
        world.rotation.x = -0.02 + Math.sin(t * 0.35) * 0.03 + mouse.y * 0.1;
        world.position.y = Math.sin(t * 0.55) * 0.07;
        core.rotation.y = t * 0.03 + mouse.x * 0.06;
        ringA.rotation.z = 0.38 + t * 0.025;
        ringB.rotation.z = -0.18 - t * 0.018;
        ringC.rotation.z = 0.12 + t * 0.012;
        orbit.rotation.y = t * 0.05;
        gem.position.y = 0.86 + Math.sin(t * 0.8 + 0.5) * 0.13;
        gem.rotation.y = t * 0.3;
        blueGem.position.y = -1.06 + Math.sin(t * 0.65 + 2.1) * 0.11;
        coinStack.position.y = 1.28 + Math.sin(t * 0.7 + 1.2) * 0.09;
        pebble.position.y = -1.46 + Math.sin(t * 0.6 + 3) * 0.1;
        camera.position.x += (mouse.x * 0.42 - camera.position.x) * 0.035;
        camera.position.y += (-mouse.y * 0.26 + Math.sin(t * 0.3) * 0.05 - camera.position.y) * 0.035;
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      };

      const loop = (now) => {
        if (disposed) return;
        raf = 0;
        if (!paused && visible) drawFrame(now);
        if (!disposed && !paused && visible && !reduced) raf = requestAnimationFrame(loop);
      };
      const kick = () => { if (!raf && !disposed && !paused && visible && !reduced) raf = requestAnimationFrame(loop); };
      const renderOnce = () => { if (!disposed) drawFrame(performance.now()); };

      const resize = () => {
        if (disposed) return;
        sizeCanvas(canvas, renderer, camera);
        renderOnce();
      };
      const ro = ('ResizeObserver' in window) ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement); else window.addEventListener('resize', resize);
      sizeCanvas(canvas, renderer, camera);

      const onVis = () => {
        paused = document.hidden;
        if (!paused) { renderOnce(); kick(); }
      };
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('pointermove', onPointer, { passive: true });
      document.addEventListener('mouseleave', onLeave);
      const offMotion = () => {
        reduced = KM.Motion && KM.Motion.isReduced();
        if (reduced && raf) { cancelAnimationFrame(raf); raf = 0; renderOnce(); }
        else kick();
      };
      if (KM.Motion && KM.Motion.onChange) KM.Motion.onChange(offMotion);

      // First render immediately, then start only if motion is allowed.
      renderOnce();
      if (reduced) { requestAnimationFrame(renderOnce); } else { kick(); }

      return {
        kind: 'hero',
        pause() { paused = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
        resume() { paused = document.hidden; if (!paused) { renderOnce(); kick(); } },
        dispose() {
          if (disposed) return; disposed = true;
          if (raf) cancelAnimationFrame(raf);
          document.removeEventListener('visibilitychange', onVis);
          window.removeEventListener('pointermove', onPointer);
          document.removeEventListener('mouseleave', onLeave);
          if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
          disposeObject(scene);
          if (envMap) envMap.dispose();
          renderer.dispose();
          try { renderer.forceContextLoss(); } catch (_) { /* ignore */ }
        }
      };
    } catch (err) {
      console.warn('[KasMate] Hero scene failed; using fallback.', err);
      try { renderer.dispose(); } catch (_) { /* ignore */ }
      return null;
    }
  }

  /* ------------------------- Cash Health 3D indicator ------------------------ */
  const HEALTH_PALETTE = {
    safe: { hot: '#10B981', deep: '#065F46', rim: '#34D399', glow: '#059669' },
    caution: { hot: '#F59E0B', deep: '#78350F', rim: '#FBBF24', glow: '#D97706' },
    critical: { hot: '#EF4444', deep: '#7F1D1D', rim: '#F87171', glow: '#DC2626' }
  };

  function mountHealth(canvas, level) {
    if (!canvas || !webglAvailable()) return null;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (err) { console.warn('[KasMate] WebGL health indicator unavailable', err); return null; }
    try {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
      camera.position.set(0, 0.12, 8.6);

      scene.add(new THREE.AmbientLight(0xcbd5e1, 0.55));
      const key = new THREE.DirectionalLight(0xffffff, 1.35); key.position.set(3, 4.5, 4.5); scene.add(key);
      const rim = new THREE.DirectionalLight(0x6ee7b7, 0.65); rim.position.set(-3.5, 1.8, -3); scene.add(rim);
      const glow = new THREE.PointLight(0x10B981, 1.9, 14, 2); glow.position.set(-2.4, -1.4, 2.8); scene.add(glow);

      const palette = HEALTH_PALETTE[level] || HEALTH_PALETTE.safe;
      const root = new THREE.Group();
      root.scale.setScalar(0.92);
      scene.add(root);

      const coreMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(palette.hot), metalness: 0.45, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.14,
        emissive: new THREE.Color(palette.deep), emissiveIntensity: 0.45, flatShading: true, envMapIntensity: 1.0
      });
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 1), coreMat); root.add(core);

      const shellMat = new THREE.MeshPhysicalMaterial({ color: 0x0b221e, metalness: 0.82, roughness: 0.24, clearcoat: 0.9, transparent: true, opacity: 0.28, envMapIntensity: 1.0 });
      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), shellMat); root.add(shell);
      const wireMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.rim), wireframe: true, transparent: true, opacity: 0.26 });
      const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.52, 1), wireMat); root.add(wire);

      const ringMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(palette.hot), metalness: 0.72, roughness: 0.26, emissive: new THREE.Color(palette.deep), emissiveIntensity: 0.55 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.034, 14, 108), ringMat);
      ring.rotation.set(1.18, 0.12, 0.32); root.add(ring);
      const ringThin = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.011, 10, 108), new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.28 }));
      ringThin.rotation.set(-0.85, 0.35, -0.22); root.add(ringThin);

      const moonMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(palette.rim), metalness: 0.5, roughness: 0.22, emissive: new THREE.Color(palette.deep), emissiveIntensity: 0.35 });
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), moonMat); moon.position.set(1.56, 0.82, 0.42); root.add(moon);

      const target = {
        hot: new THREE.Color(palette.hot), deep: new THREE.Color(palette.deep), rim: new THREE.Color(palette.rim), glow: new THREE.Color(palette.glow)
      };
      let reduced = KM.Motion && KM.Motion.isReduced();
      let paused = document.hidden; let raf = 0; let disposed = false;
      const started = performance.now();

      const drawFrame = (now) => {
        const t = (now - started) / 1000;
        root.rotation.y = t * 0.18;
        root.rotation.x = Math.sin(t * 0.4) * 0.07;
        root.position.y = Math.sin(t * 0.85) * 0.06;
        core.rotation.y = -t * 0.12; core.rotation.z = Math.sin(t * 0.4) * 0.05;
        wire.rotation.y = t * 0.1; wire.rotation.x = 0.2 + Math.sin(t * 0.3) * 0.1;
        ring.rotation.z = 0.32 + t * 0.05;
        ringThin.rotation.z = -0.22 - t * 0.035;
        moon.position.y = 0.86 + Math.sin(t * 0.9) * 0.12;
        // Smooth palette transition
        coreMat.color.lerp(target.hot, 0.08); coreMat.emissive.lerp(target.deep, 0.08);
        ringMat.color.lerp(target.hot, 0.08); ringMat.emissive.lerp(target.deep, 0.08);
        wireMat.color.lerp(target.rim, 0.08); moonMat.color.lerp(target.rim, 0.08);
        glow.color.lerp(target.glow, 0.08);
        renderer.render(scene, camera);
      };
      const kick = () => { if (!raf && !disposed && !paused && !reduced) raf = requestAnimationFrame(loop); };
      const loop = (now) => { raf = 0; if (disposed || paused) return; drawFrame(now); if (!disposed && !paused && !reduced) raf = requestAnimationFrame(loop); };
      const renderOnce = () => { if (!disposed) drawFrame(performance.now()); };
      const resize = () => {
        if (disposed) return;
        const r = canvas.getBoundingClientRect(); const w = Math.max(1, r.width || 190), h = Math.max(1, r.height || 190);
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); renderOnce();
      };
      const ro = ('ResizeObserver' in window) ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement); else window.addEventListener('resize', resize);
      resize();
      const onVis = () => { paused = document.hidden; if (!paused) { renderOnce(); kick(); } };
      document.addEventListener('visibilitychange', onVis);
      const offMotion = () => {
        reduced = KM.Motion && KM.Motion.isReduced();
        if (reduced && raf) { cancelAnimationFrame(raf); raf = 0; renderOnce(); }
        else kick();
      };
      if (KM.Motion && KM.Motion.onChange) KM.Motion.onChange(offMotion);
      renderOnce();
      if (!reduced) kick();

      return {
        kind: 'health',
        setState(nextLevel) {
          const p = HEALTH_PALETTE[nextLevel] || HEALTH_PALETTE.safe;
          target.hot.set(p.hot); target.deep.set(p.deep); target.rim.set(p.rim); target.glow.set(p.glow);
          // In reduced mode or paused, snap then draw once so the state is always reflected.
          if (reduced || paused) {
            coreMat.color.copy(target.hot); coreMat.emissive.copy(target.deep); ringMat.color.copy(target.hot); ringMat.emissive.copy(target.deep);
            wireMat.color.copy(target.rim); moonMat.color.copy(target.rim); glow.color.copy(target.glow);
            renderOnce();
          }
        },
        dispose() {
          if (disposed) return; disposed = true;
          if (raf) cancelAnimationFrame(raf);
          document.removeEventListener('visibilitychange', onVis);
          if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
          disposeObject(scene);
          renderer.dispose();
          try { renderer.forceContextLoss(); } catch (_) { /* ignore */ }
        }
      };
    } catch (err) {
      console.warn('[KasMate] Health scene failed; using fallback.', err);
      try { renderer.dispose(); } catch (_) { /* ignore */ }
      return null;
    }
  }

  KM.ThreeScene = { webglAvailable, mountHero, mountHealth, HEALTH_PALETTE };
})();
