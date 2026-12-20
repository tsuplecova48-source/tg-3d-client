window.GameBrainrot = (function() {
  let running = false, rafId = null, player = null, brainrots = [], carried = null, socket = null, lastSent = 0;
  let coins = parseInt(localStorage.getItem('coins') || '0');

  const BRAINROT_TYPES = [
    { name: 'Tralalero', emoji: '🦈', color: 0x00bcd4, value: 15 },
    { name: 'Bombardiro', emoji: '🐊', color: 0x8bc34a, value: 25 },
    { name: 'Tung Tung', emoji: '🪵', color: 0x795548, value: 35 },
    { name: 'Lirili', emoji: '🐘', color: 0x9e9e9e, value: 50 },
    { name: 'Ballerina', emoji: '🩰', color: 0xff4081, value: 70 }
  ];

  function init() {
    const { scene } = window.APP.createScene(0x1a1a2e);
    window.APP.createGround(0x2e2e4e);

    // Точка сбора (зелёный круг в центре)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 0.5, 32),
      new THREE.MeshStandardMaterial({ color: 0x4caf50 })
    );
    base.position.set(0, 0.25, 0);
    base.receiveShadow = true;
    scene.add(base);

    player = { mesh: window.APP.makePlayerMesh(0x2196f3), x: 0, y: 0, z: 0, rotY: 0, speed: 7 };
    scene.add(player.mesh);
    window.APP.player = player;

    // Спавним брейнротов по кругу
    for (let i = 0; i < 12; i++) {
      const type = BRAINROT_TYPES[i % BRAINROT_TYPES.length];
      const angle = (i / 12) * Math.PI * 2;
      spawnBrainrot(type, Math.cos(angle) * 20, Math.sin(angle) * 20);
    }

    createUI();

    socket = window.APP.connectSocket();
    setupSocketHandlers(socket);
    window.APP.setupJoystick();
    window.APP.setupCameraSwipe();

    running = true;
    animate();
  }

  function spawnBrainrot(type, x, z) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 1.2),
      new THREE.MeshStandardMaterial({ color: type.color })
    );
    mesh.position.set(x, 0.6, z);
    mesh.castShadow = true;
    window.APP.scene.add(mesh);
    brainrots.push({ mesh, x, z, type });
  }

  function createUI() {
    const coinsEl = document.createElement('div');
    coinsEl.id = 'coinsEl';
    coinsEl.style.cssText = 'position:fixed;top:10px;right:10px;color:#fff;font-family:sans-serif;font-size:15px;font-weight:bold;background:rgba(0,0,0,0.5);padding:6px 14px;border-radius:20px;z-index:20;';
    coinsEl.textContent = '💰 ' + coins;
    window.APP.container.appendChild(coinsEl);

    const stealBtn = document.createElement('div');
    stealBtn.style.cssText = 'position:fixed;right:20px;bottom:40px;width:90px;height:90px;border-radius:50%;background:rgba(156,39,176,0.85);color:#fff;font-family:sans-serif;font-size:13px;font-weight:bold;border:2px solid rgba(255,255,255,0.7);z-index:20;touch-action:none;display:flex;align-items:center;justify-content:center;text-align:center;';
    stealBtn.textContent = '💀 Украсть';
    window.APP.container.appendChild(stealBtn);
    stealBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handleSteal(); }, { passive: false });
    stealBtn.addEventListener('click', handleSteal);

    const sellBtn = document.createElement('div');
    sellBtn.style.cssText = stealBtn.style.cssText.replace('bottom:40px', 'bottom:140px').replace('rgba(156,39,176,0.85)', 'rgba(76,175,80,0.85)');
    sellBtn.textContent = '💰 Продать';
    window.APP.container.appendChild(sellBtn);
    sellBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handleSell(); }, { passive: false });
    sellBtn.addEventListener('click', handleSell);
  }

  function handleSteal() {
    if (carried) {
      window.APP.infoEl.textContent = 'У тебя уже есть брейнрот!';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      return;
    }
    let nearest = null, minDist = 3;
    for (const b of brainrots) {
      if (b.stolen) continue;
      const d = Math.hypot(player.x - b.x, player.z - b.z);
      if (d < minDist) { minDist = d; nearest = b; }
    }
    if (!nearest) {
      window.APP.infoEl.textContent = 'Подойди к кубику';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      return;
    }
    nearest.stolen = true;
    carried = nearest;
    window.APP.infoEl.textContent = 'Украл ' + nearest.type.name + '!';
    setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
  }

  function handleSell() {
    if (!carried) {
      window.APP.infoEl.textContent = 'Нечего продавать';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      return;
    }
    // Проверяем, что игрок в центре (на зелёном круге)
    const dist = Math.hypot(player.x, player.z);
    if (dist > 5) {
      window.APP.infoEl.textContent = 'Вернись в центр (зелёный круг)';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      return;
    }
    coins += carried.type.value;
    localStorage.setItem('coins', coins);
    document.getElementById('coinsEl').textContent = '💰 ' + coins;
    window.APP.scene.remove(carried.mesh);
    brainrots = brainrots.filter(b => b !== carried);
    carried = null;
    window.APP.infoEl.textContent = 'Продано!';
    setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
  }

  function setupSocketHandlers(socket) {
    socket.on('currentPlayers', (players) => {
      Object.values(players).forEach((p) => { if (p.id !== socket.id) addOtherPlayer(p); });
    });
    socket.on('newPlayer', addOtherPlayer);
    socket.on('playerMoved', (p) => {
      const m = window.APP.otherPlayers[p.id];
      if (m) { m.position.set(p.x, p.y, p.z); m.rotation.y = p.rotY; }
    });
    socket.on('playerLeft', (id) => {
      if (window.APP.otherPlayers[id]) {
        window.APP.scene.remove(window.APP.otherPlayers[id]);
        delete window.APP.otherPlayers[id];
      }
    });
  }

  function addOtherPlayer(p) {
    if (window.APP.otherPlayers[p.id]) return;
    const mesh = window.APP.makePlayerMesh(p.color || 0xff5722);
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.y = p.rotY || 0;
    window.APP.scene.add(mesh);
    window.APP.otherPlayers[p.id] = mesh;
  }

  function animate() {
    if (!running) return;
    rafId = requestAnimationFrame(animate);
    const dt = window.APP.clock.getDelta();
    window.APP.camYaw += (window.APP.camYawTarget - window.APP.camYaw) * 0.15;
    window.APP.camPitch += (window.APP.camPitchTarget - window.APP.camPitch) * 0.15;

    const { moveX, moveZ, len } = window.APP.getMoveInput();
    if (len > 0.05) {
      const forward = new THREE.Vector3(-Math.sin(window.APP.camYaw), 0, -Math.cos(window.APP.camYaw));
      const right = new THREE.Vector3(Math.cos(window.APP.camYaw), 0, -Math.sin(window.APP.camYaw));
      const dir = new THREE.Vector3().addScaledVector(forward, -moveZ).addScaledVector(right, moveX);
      dir.normalize();
      player.x += dir.x * player.speed * dt;
      player.z += dir.z * player.speed * dt;
      player.rotY = Math.atan2(dir.x, dir.z);
    }

    player.mesh.position.set(player.x, 0, player.z);
    player.mesh.rotation.y = player.rotY;

    // Если несём брейнрот — он парит над головой
    if (carried) {
      carried.mesh.position.set(player.x, player.y + 2.8, player.z);
      carried.mesh.rotation.y += dt * 2;
    }

    window.APP.updateCamera(player);

    const t = performance.now();
    if (t - lastSent > 50 && socket.connected) {
      socket.emit('move', { x: player.x, y: 0, z: player.z, rotY: player.rotY });
      lastSent = t;
    }

    window.APP.renderer.render(window.APP.scene, window.APP.camera);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (socket) socket.disconnect();
    for (const id in window.APP.otherPlayers) {
      if (window.APP.scene) window.APP.scene.remove(window.APP.otherPlayers[id]);
    }
    window.APP.otherPlayers = {};
    brainrots = [];
    carried = null;
    player = null;
  }

  return { start: init, stop: stop };
})();
