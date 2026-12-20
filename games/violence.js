window.GameViolence = (function() {
  let running = false, rafId = null, player = null, socket = null, lastSent = 0;
  let hp = 100, maxHp = 100, kills = 0, respawnTimer = 0, invuln = 0;
  let hpBarEl = null, killsEl = null, attackBtn = null;

  function init() {
    const { scene } = window.APP.createScene(0x263238); // тёмное небо
    window.APP.createGround(0x37474f);

    // Арена — стены по кругу
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x455a64 });
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 1), wallMat);
      wall.position.set(Math.cos(angle) * 28, 2, Math.sin(angle) * 28);
      wall.rotation.y = -angle + Math.PI / 2;
      wall.castShadow = true;
      wall.receiveShadow = true;
      scene.add(wall);
    }

    // Пара укрытий внутри
    const covers = [[8, 8], [-8, 8], [8, -8], [-8, -8], [0, 14], [0, -14]];
    covers.forEach(([x, z]) => {
      const cover = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 2.5, 2.5),
        new THREE.MeshStandardMaterial({ color: 0x607d8b })
      );
      cover.position.set(x, 1.25, z);
      cover.castShadow = true;
      cover.receiveShadow = true;
      scene.add(cover);
    });

    // Игрок
    player = {
      mesh: window.APP.makePlayerMesh(0x2196f3),
      x: 0, y: 0, z: 0, rotY: 0, speed: 6.5
    };
    scene.add(player.mesh);
    window.APP.player = player;

    hp = maxHp; kills = 0; respawnTimer = 0; invuln = 2;

    createUI();

    socket = window.APP.connectSocket();
    setupSocketHandlers(socket);
    window.APP.setupJoystick();
    window.APP.setupCameraSwipe();

    running = true;
    animate();
  }

  function createUI() {
    // HP-бар сверху
    hpBarEl = document.createElement('div');
    hpBarEl.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);width:220px;height:22px;background:rgba(0,0,0,0.6);border-radius:12px;overflow:hidden;z-index:20;border:2px solid rgba(255,255,255,0.5);';
    const hpFill = document.createElement('div');
    hpFill.id = 'hpFill';
    hpFill.style.cssText = 'width:100%;height:100%;background:#4caf50;transition:width 0.15s;';
    hpBarEl.appendChild(hpFill);
    const hpText = document.createElement('div');
    hpText.id = 'hpText';
    hpText.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-family:sans-serif;font-size:13px;font-weight:bold;';
    hpText.textContent = '❤️ 100 / 100';
    hpBarEl.appendChild(hpText);
    window.APP.container.appendChild(hpBarEl);

    // Счётчик убийств
    killsEl = document.createElement('div');
    killsEl.style.cssText = 'position:fixed;top:10px;right:10px;color:#fff;font-family:sans-serif;font-size:15px;font-weight:bold;background:rgba(0,0,0,0.5);padding:6px 14px;border-radius:20px;z-index:20;';
    killsEl.textContent = '⚔️ 0';
    window.APP.container.appendChild(killsEl);

    // Кнопка атаки
    attackBtn = document.createElement('div');
    attackBtn.style.cssText = 'position:fixed;right:20px;bottom:40px;width:100px;height:100px;border-radius:50%;background:rgba(244,67,54,0.9);color:#fff;font-family:sans-serif;font-size:15px;font-weight:bold;border:3px solid rgba(255,255,255,0.8);z-index:20;touch-action:none;display:flex;align-items:center;justify-content:center;text-align:center;';
    attackBtn.textContent = '⚔️ Атака';
    window.APP.container.appendChild(attackBtn);
    attackBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handleAttack(); }, { passive: false });
    attackBtn.addEventListener('click', handleAttack);
  }

  function updateHpUI() {
    const fill = document.getElementById('hpFill');
    const text = document.getElementById('hpText');
    if (!fill || !text) return;
    const pct = Math.max(0, hp / maxHp) * 100;
    fill.style.width = pct + '%';
    fill.style.background = pct > 50 ? '#4caf50' : (pct > 25 ? '#ff9800' : '#f44336');
    text.textContent = '❤️ ' + Math.max(0, Math.round(hp)) + ' / ' + maxHp;
  }

  function handleAttack() {
    if (respawnTimer > 0) return;
    // Ищем ближайшего другого игрока в радиусе 3.5
    let nearestId = null, minDist = 3.5;
    for (const id in window.APP.otherPlayers) {
      const m = window.APP.otherPlayers[id];
      const d = Math.hypot(player.x - m.position.x, player.z - m.position.z);
      if (d < minDist) { minDist = d; nearestId = id; }
    }
    if (nearestId) {
      // Отправляем удар
      socket.emit('attack', { targetId: nearestId, damage: 25 });
      // Визуальный эффект
      const m = window.APP.otherPlayers[nearestId];
      m.scale.set(1.2, 1.2, 1.2);
      setTimeout(() => m.scale.set(1, 1, 1), 120);
      window.APP.infoEl.textContent = 'Удар!';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 800);
    } else {
      window.APP.infoEl.textContent = 'Нет цели рядом';
      setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 800);
    }
  }

  function takeDamage(dmg) {
    if (invuln > 0 || respawnTimer > 0) return;
    hp -= dmg;
    updateHpUI();
    if (hp <= 0) {
      hp = 0;
      updateHpUI();
      respawnTimer = 3;
      // Прячем игрока
      player.mesh.visible = false;
      window.APP.infoEl.textContent = '💀 Ты убит! Респавн через 3 сек...';
    }
  }

  function respawn() {
    hp = maxHp;
    invuln = 2;
    player.x = Math.random() * 10 - 5;
    player.z = Math.random() * 10 - 5;
    player.mesh.visible = true;
    updateHpUI();
    window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён';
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

    // Получаем удар
    socket.on('attacked', (data) => {
      if (data.targetId === socket.id) {
        takeDamage(data.damage);
      }
    });

    // Кого-то убили (мы нанесли смертельный удар)
    socket.on('kill', (data) => {
      if (data.killerId === socket.id) {
        kills += 1;
        killsEl.textContent = '⚔️ ' + kills;
        window.APP.infoEl.textContent = '🔥 Убийство!';
        setTimeout(() => window.APP.infoEl.textContent = socket.connected ? '🟢 Онлайн' : '🔴 Отключён', 1500);
      }
    });

    // Игрок возродился
    socket.on('playerRespawn', (data) => {
      const m = window.APP.otherPlayers[data.id];
      if (m) {
        m.visible = true;
        m.position.set(data.x, 0, data.z);
      }
    });

    // Игрок умер (его меш пропадает)
    socket.on('playerDied', (data) => {
      const m = window.APP.otherPlayers[data.id];
      if (m) m.visible = false;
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

    // Таймеры
    if (invuln > 0) invuln -= dt;
    if (respawnTimer > 0) {
      respawnTimer -= dt;
      if (respawnTimer <= 0) respawn();
    }

    window.APP.camYaw += (window.APP.camYawTarget - window.APP.camYaw) * 0.15;
    window.APP.camPitch += (window.APP.camPitchTarget - window.APP.camPitch) * 0.15;

    const { moveX, moveZ, len } = window.APP.getMoveInput();
    if (len > 0.05 && respawnTimer <= 0) {
      const forward = new THREE.Vector3(-Math.sin(window.APP.camYaw), 0, -Math.cos(window.APP.camYaw));
      const right = new THREE.Vector3(Math.cos(window.APP.camYaw), 0, -Math.sin(window.APP.camYaw));
      const dir = new THREE.Vector3().addScaledVector(forward, -moveZ).addScaledVector(right, moveX);
      dir.normalize();
      player.x += dir.x * player.speed * dt;
      player.z += dir.z * player.speed * dt;
      player.rotY = Math.atan2(dir.x, dir.z);

      // Ограничение по арене (радиус 26)
      const r = Math.hypot(player.x, player.z);
      if (r > 26) {
        player.x = (player.x / r) * 26;
        player.z = (player.z / r) * 26;
      }
    }

    player.mesh.position.set(player.x, 0, player.z);
    player.mesh.rotation.y = player.rotY;

    // Мигание при неуязвимости
    if (invuln > 0) {
      player.mesh.visible = Math.floor(performance.now() / 100) % 2 === 0;
    } else if (respawnTimer <= 0) {
      player.mesh.visible = true;
    }

    window.APP.updateCamera(player);

    const t = performance.now();
    if (t - lastSent > 50 && socket.connected && respawnTimer <= 0) {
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
    player = null;
  }

  return { start: init, stop: stop };
})();
