window.GameAdoptMe = (function() {
  let running = false, rafId = null, player = null, pets = [], socket = null, lastSent = 0;
  let ownedPets = JSON.parse(localStorage.getItem('pets') || '[]');
  let coins = parseInt(localStorage.getItem('coins') || '0');

  const PET_TYPES = {
    dog: { name: 'Собака', emoji: '🐶', price: 50, color: 0x8d6e63, size: 0.7 },
    cat: { name: 'Кошка', emoji: '🐱', price: 80, color: 0xffb74d, size: 0.6 },
    dragon: { name: 'Дракон', emoji: '🐉', price: 200, color: 0xab47bc, size: 0.9 }
  };

  function init() {
    const { scene } = window.APP.createScene(0xffe0b2);
    window.APP.createGround(0x8bc34a);

    for (let i = 0; i < 16; i++) {
      const tree = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, 3, 8),
        new THREE.MeshStandardMaterial({ color: 0x5d4037 })
      );
      const angle = (i / 16) * Math.PI * 2;
      tree.position.set(Math.cos(angle) * 30, 1.5, Math.sin(angle) * 30);
      tree.castShadow = true;
      scene.add(tree);
    }

    player = { mesh: window.APP.makePlayerMesh(0x2196f3), x: 0, y: 0, z: 0, rotY: 0, speed: 6 };
    scene.add(player.mesh);
    window.APP.player = player;

    ownedPets.forEach((petId, i) => spawnPet(petId, i));
    createUI();

    socket = window.APP.connectSocket();
    setupSocketHandlers(socket);
    window.APP.setupJoystick();
    window.APP.setupCameraSwipe();

    running = true;
    animate();
  }

  function spawnPet(type, index) {
    const info = PET_TYPES[type];
    if (!info) return;
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(info.size, info.size, info.size),
      new THREE.MeshStandardMaterial({ color: info.color })
    );
    body.position.y = info.size / 2;
    body.castShadow = true;
    g.add(body);
    g.position.set(2 + index * 1.5, 0, 2 + index * 1.5);
    window.APP.scene.add(g);
    pets.push({ mesh: g, x: g.position.x, z: g.position.z });
  }

  function createUI() {
    const coinsEl = document.createElement('div');
    coinsEl.id = 'coinsEl';
    coinsEl.style.cssText = 'position:fixed;top:10px;right:10px;color:#fff;font-family:sans-serif;font-size:15px;font-weight:bold;background:rgba(0,0,0,0.5);padding:6px 14px;border-radius:20px;z-index:20;';
    coinsEl.textContent = '💰 ' + coins;
    window.APP.container.appendChild(coinsEl);

    const shopBtn = document.createElement('div');
    shopBtn.style.cssText = 'position:fixed;left:20px;top:10px;padding:10px 18px;background:rgba(255,152,0,0.9);color:#fff;border-radius:20px;font-family:sans-serif;font-size:14px;font-weight:bold;z-index:20;border:2px solid rgba(255,255,255,0.6);cursor:pointer;';
    shopBtn.textContent = '🛒 Магазин';
    window.APP.container.appendChild(shopBtn);
    shopBtn.addEventListener('click', openShop);
  }

  function openShop() {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;';

    const title = document.createElement('h2');
    title.textContent = '🛒 Магазин питомцев';
    title.style.color = '#fff';
    modal.appendChild(title);

    Object.entries(PET_TYPES).forEach(([type, info]) => {
      const card = document.createElement('div');
      card.style.cssText = 'width:min(80%,320px);padding:14px;background:#fff;border-radius:14px;display:flex;align-items:center;justify-content:space-between;font-family:sans-serif;';
      card.innerHTML = `<div><div style="font-size:28px">${info.emoji}</div><div style="font-weight:bold">${info.name}</div><div style="color:#666;font-size:13px">${info.price} 💰</div></div>`;
      
      const buyBtn = document.createElement('button');
      buyBtn.textContent = 'Купить';
      buyBtn.style.cssText = 'padding:8px 18px;background:#4caf50;color:#fff;border:none;border-radius:10px;font-weight:bold;font-size:14px;';
      buyBtn.addEventListener('click', () => {
        if (coins >= info.price) {
          coins -= info.price;
          localStorage.setItem('coins', coins);
          ownedPets.push(type);
          localStorage.setItem('pets', JSON.stringify(ownedPets));
          document.getElementById('coinsEl').textContent = '💰 ' + coins;
          spawnPet(type, ownedPets.length - 1);
          modal.remove();
        } else {
          alert('Не хватает монет! Играй в Grow a Garden.');
        }
      });
      card.appendChild(buyBtn);
      modal.appendChild(card);
    });

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Закрыть';
    closeBtn.style.cssText = 'padding:10px 30px;background:#f44336;color:#fff;border:none;border-radius:10px;font-weight:bold;font-size:15px;margin-top:10px;';
    closeBtn.addEventListener('click', () => modal.remove());
    modal.appendChild(closeBtn);

    window.APP.container.appendChild(modal);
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

    pets.forEach((pet, i) => {
      const targetX = player.x - Math.sin(player.rotY) * (2 + i * 1.2);
      const targetZ = player.z - Math.cos(player.rotY) * (2 + i * 1.2);
      pet.x += (targetX - pet.x) * 0.05;
      pet.z += (targetZ - pet.z) * 0.05;
      pet.mesh.position.set(pet.x, 0, pet.z);
    });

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
    pets = [];
    player = null;
  }

  return { start: init, stop: stop };
})();
