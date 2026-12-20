window.GameGrowGarden = (function() {
  let running = false;
  let rafId = null;
  let plots = [];
  let player = null;
  let socket = null;
  let lastSent = 0;
  let coins = parseInt(localStorage.getItem('coins') || '0');

  function init() {
    const { scene, camera, renderer } = window.APP.createScene(0x87ceeb);
    window.APP.createGround(0x4caf50);

    // Сетка
    const grid = new THREE.GridHelper(200, 40, 0x2e7d32, 0x2e7d32);
    grid.position.y = 0.01;
    scene.add(grid);

    // Деревья
    for (let i = 0; i < 14; i++) {
      const tree = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 3, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x795548 })
      );
      const angle = (i / 14) * Math.PI * 2;
      tree.position.set(Math.cos(angle) * 28, 1.5, Math.sin(angle) * 28);
      tree.castShadow = true;
      scene.add(tree);
    }

    // Игрок
    player = { mesh: window.APP.makePlayerMesh(0x2196f3), x: 0, y: 0, z: 0, rotY: 0, speed: 6 };
    scene.add(player.mesh);
    window.APP.player = player;

    // Грядки
    const plotPositions = [[5,0],[5,4],[5,-4],[-5,0],[-5,4],[-5,-4]];
    plotPositions.forEach(([x, z]) => {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.2, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x5d4037 })
      );
      base.position.set(x, 0.1, z);
      base.receiveShadow = true;
      scene.add(base);

      const sprout = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.5, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x8bc34a })
      );
      sprout.position.set(x, 0.4, z);
      sprout.visible = false;
      sprout.castShadow = true;
      scene.add(sprout);

      plots.push({ base, sprout, x, z, planted: false, plantedAt: 0, ready: false });
    });

    // UI
    createUI();

    // Socket
    socket = window.APP.connectSocket();
    setupSocketHandlers(socket);

    window.APP.setupJoystick();
    window.APP.setupCameraSwipe();

    running = true;
    animate();
  }

  function createUI() {
    // Монеты
    const coinsEl = document.createElement('div');
    coinsEl.id = 'coinsEl';
    coinsEl.style.cssText = `
      position:fixed; top:10px; right:10px; color:#fff; font-family:sans-serif;
      font-size:15px; font-weight:bold; background:rgba(0,0,0,0.5);
      padding:6px 14px; border-radius:20px; z-index:20;
    `;
    coinsEl.textContent = '💰 ' + coins;
    window.APP.container.appendChild(coinsEl);

    // Кнопка действия
    const actionBtn = document.createElement('div');
    actionBtn.id = 'actionBtn';
    actionBtn.style.cssText = `
      position:fixed; right:20px; bottom:40px; width:90px; height:90px;
      border-radius:50%; background:rgba(76,175,80,0.85); color:#fff;
      font-family:sans-serif; font-size:13px; font-weight:bold;
      border:2px solid rgba(255,255,255,0.7); z-index:20; touch-action:none;
      display:flex; align-items:center; justify-content:center; text-align:center;
    `;
    actionBtn.textContent = '🌱 Посадить';
    window.APP.container.appendChild(actionBtn);

    actionBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handleAction(); }, { passive: false });
    actionBtn.addEventListener('click', handleAction);

    // Кнопка прыжка
    const jumpBtn = document.createElement('div');
    jumpBtn.id = 'jumpBtn';
    jumpBtn.style.cssText = actionBtn.style.cssText.replace('bottom:40px', 'bottom:140px').replace('rgba(76,175,80,0.85)', 'rgba(33,150,243,0.85)');
    jumpBtn.textContent = '⤴ Прыжок';
    window.APP.container.appendChild(jumpBtn);

    jumpBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handleJump(); }, { passive: false });
    jumpBtn.addEventListener('click', handleJump);
  }

  function handleAction() {
    let nearest = null, minDist = 4;
    for (const p of plots) {
      const d = Math.hypot(player.x - p.x, player.z - p.z);
      if (d < minDist) { minDist = d; nearest = p; }
    }
    if (!nearest) {
      window.APP.infoEl.textContent = 'Подойди к грядке';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      return;
    }
    if (!nearest.planted) {
      nearest.planted = true;
      nearest.plantedAt = performance.now() / 1000;
      nearest.ready = false;
      nearest.sprout.visible = true;
      nearest.sprout.scale.set(0.4, 0.4, 0.4);
    } else if (nearest.ready) {
      nearest.planted = false;
      nearest.ready = false;
      nearest.sprout.visible = false;
      coins += 10;
      localStorage.setItem('coins', coins);
      document.getElementById('coinsEl').textContent = '💰 ' + coins;
    } else {
      window.APP.infoEl.textContent = 'Ещё растёт...';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
    }
  }

  function handleJump() {
    if (player.onGround !== false) {
      player.vy = 7;
      player.onGround = false;
    }
  }

  function setupSocketHandlers(socket) {
    socket.on('currentPlayers', (players) => {
      Object.values(players).forEach((p) => {
        if (p.id !== socket.id) addOtherPlayer(p);
      });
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
    const now = performance.now() / 1000;

    window.APP.camYaw += (window.APP.camYawTarget - window.APP.camYaw) * 0.15;
    window.APP.camPitch += (window.APP.camPitchTarget - window.APP.camPitch) * 0.15;

    const { moveX, moveZ, len } = window.APP.getMoveInput();

    if (len > 0.05) {
      const forward = new THREE.Vector3(-Math.sin(window.APP.camYaw), 0, -Math.cos(window.APP.camYaw));
      const right = new THREE.Vector3(Math.cos(window.APP.camYaw), 0, -Math.sin(window.APP.camYaw));
      const dir = new THREE.Vector3()
        .addScaledVector(forward, -moveZ)
        .addScaledVector(right, moveX);
      dir.normalize();

      player.x += dir.x * player.speed * dt;
      player.z += dir.z * player.speed * dt;
      player.rotY = Math.atan2(dir.x, dir.z);
    }

    if (player.onGround === false) {
      player.y += player.vy * dt;
      player.vy -= 20 * dt;
      if (player.y <= 0) { player.y = 0; player.vy = 0; player.onGround = true; }
    }

    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.rotY;

    window.APP.updateCamera(player);

    for (const p of plots) {
      if (p.planted && !p.ready) {
        const elapsed = now - p.plantedAt;
        const progress = Math.min(elapsed / 15, 1);
        const s = 0.4 + progress * 1.1;
        p.sprout.scale.set(s, s, s);
        if (progress >= 1) {
          p.ready = true;
          p.sprout.material.color.set(0xffeb3b);
        }
      }
    }

    const t = performance.now();
    if (t - lastSent > 50 && socket.connected) {
      socket.emit('move', { x: player.x, y: player.y, z: player.z, rotY: player.rotY });
      lastSent = t;
    }

    window.APP.renderer.render(window.APP.scene, window.APP.camera);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (socket) socket.disconnect();
    // Очищаем otherPlayers
    for (const id in window.APP.otherPlayers) {
      if (window.APP.scene) window.APP.scene.remove(window.APP.otherPlayers[id]);
    }
    window.APP.otherPlayers = {};
    plots = [];
    player = null;
  }

  return { start: init, stop: stop };
})();
