// ===== TELEGRAM =====
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  try { tg.lockOrientation('landscape'); } catch (e) {}
}

// ===== ГЛОБАЛЬНЫЕ ССЫЛКИ =====
window.APP = {
  scene: null,
  camera: null,
  renderer: null,
  clock: null,
  socket: null,
  player: null,
  otherPlayers: {},
  joystick: document.getElementById('joystick'),
  stick: document.getElementById('stick'),
  infoEl: document.getElementById('info'),
  container: document.getElementById('gameContainer'),
  joyVec: { x: 0, y: 0 },
  joyActive: false,
  camYaw: 0, camYawTarget: 0,
  camPitch: 0.35, camPitchTarget: 0.35,
  coins: 0
};

const SERVER_URL = 'https://tg-3d-game.onrender.com';

// ===== ЛОББИ =====
document.querySelectorAll('.game-card').forEach(card => {
  card.addEventListener('click', () => {
    const gameName = card.dataset.game;
    startGame(gameName);
  });
});

document.getElementById('backBtn').addEventListener('click', () => {
  stopGame();
});

function startGame(name) {
  document.getElementById('lobby').style.display = 'none';
  document.getElementById('backBtn').style.display = 'block';
  window.APP.container.style.display = 'block';
  window.APP.joystick.style.display = 'block';
  window.APP.infoEl.style.display = 'block';

  // Очищаем контейнер
  window.APP.container.innerHTML = '';

  // Запускаем нужную игру
  const gameModules = {
    growgarden: window.GameGrowGarden,
    adoptme: window.GameAdoptMe,
    brainrot: window.GameBrainrot,
    violence: window.GameViolence
  };
  const mod = gameModules[name];
  if (mod && mod.start) {
    mod.start();
  } else {
    console.error('Game not found:', name);
  }
}

function stopGame() {
  // Останавливаем все игры
  ['GameGrowGarden','GameAdoptMe','GameBrainrot','GameViolence'].forEach(k => {
    if (window[k] && window[k].stop) window[k].stop();
  });

  // Показываем лобби
  document.getElementById('lobby').style.display = 'flex';
  document.getElementById('backBtn').style.display = 'none';
  window.APP.container.style.display = 'none';
  window.APP.joystick.style.display = 'none';
  window.APP.infoEl.style.display = 'none';
  window.APP.container.innerHTML = '';
}

// ===== ОБЩИЕ ФУНКЦИИ (используются всеми играми) =====

// Создать 3D-сцену
window.APP.createScene = function(bgColor = 0x87ceeb) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bgColor);
  scene.fog = new THREE.Fog(bgColor, 40, 100);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  window.APP.container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.0);
  sun.position.set(10, 20, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  scene.add(sun);

  window.APP.scene = scene;
  window.APP.camera = camera;
  window.APP.renderer = renderer;
  window.APP.clock = new THREE.Clock();

  return { scene, camera, renderer };
};

// Создать землю
window.APP.createGround = function(color = 0x4caf50) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  window.APP.scene.add(ground);
  return ground;
};

// Создать персонажа
window.APP.makePlayerMesh = function(color = 0x2196f3) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1.6, 0.8),
    new THREE.MeshStandardMaterial({ color })
  );
  body.position.y = 0.8; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.8, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xffdbac })
  );
  head.position.y = 2.0; head.castShadow = true; g.add(head);
  return g;
};

// Подключить Socket.IO
window.APP.connectSocket = function() {
  const socket = io(SERVER_URL, { transports: ['websocket'] });
  window.APP.socket = socket;

  socket.on('connect', () => {
    window.APP.infoEl.textContent = '🟢 Онлайн';
  });
  socket.on('disconnect', () => {
    window.APP.infoEl.textContent = '🔴 Отключён';
  });

  return socket;
};

// Настроить джойстик
window.APP.setupJoystick = function() {
  const { joystick, stick } = window.APP;

  function joyStart(e) { e.preventDefault(); window.APP.joyActive = true; }
  function joyMove(e) {
    if (!window.APP.joyActive) return;
    e.preventDefault();
    const touch = e.touches ? e.touches[0] : e;
    const rect = joystick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = touch.clientX - cx;
    let dy = touch.clientY - cy;
    const max = rect.width / 2 - 25;
    const dist = Math.hypot(dx, dy);
    if (dist > max) { dx = (dx / dist) * max; dy = (dy / dist) * max; }
    stick.style.left = (rect.width / 2 + dx) + 'px';
    stick.style.top = (rect.height / 2 + dy) + 'px';
    window.APP.joyVec.x = dx / max;
    window.APP.joyVec.y = dy / max;
  }
  function joyEnd(e) {
    if (e) e.preventDefault();
    window.APP.joyActive = false;
    window.APP.joyVec.x = 0; window.APP.joyVec.y = 0;
    stick.style.left = '50%'; stick.style.top = '50%';
  }

  joystick.addEventListener('touchstart', joyStart, { passive: false });
  joystick.addEventListener('touchmove', joyMove, { passive: false });
  joystick.addEventListener('touchend', joyEnd, { passive: false });
};

// Настроить свайп камеры
window.APP.setupCameraSwipe = function() {
  const { renderer } = window.APP;
  let swipeActive = false;
  let lastTouch = { x: 0, y: 0 };

  function isOnUI(x, y) {
    const r = window.APP.joystick.getBoundingClientRect();
    if (window.APP.joystick.style.display !== 'none' &&
        x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    return false;
  }

  renderer.domElement.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    if (isOnUI(t.clientX, t.clientY)) return;
    swipeActive = true;
    lastTouch.x = t.clientX;
    lastTouch.y = t.clientY;
  }, { passive: true });

  renderer.domElement.addEventListener('touchmove', (e) => {
    if (!swipeActive) return;
    const t = e.touches[0];
    const dx = t.clientX - lastTouch.x;
    const dy = t.clientY - lastTouch.y;
    lastTouch.x = t.clientX;
    lastTouch.y = t.clientY;
    window.APP.camYawTarget -= dx * 0.008;
    window.APP.camPitchTarget = Math.max(-0.1, Math.min(0.9, window.APP.camPitchTarget + dy * 0.005));
  }, { passive: true });

  renderer.domElement.addEventListener('touchend', () => { swipeActive = false; }, { passive: true });
};

// Обновить камеру от третьего лица
window.APP.updateCamera = function(player) {
  const camDist = 8;
  const camHeight = 5 + window.APP.camPitch * 6;
  const camX = player.x + Math.sin(window.APP.camYaw) * camDist;
  const camZ = player.z + Math.cos(window.APP.camYaw) * camDist;
  window.APP.camera.position.lerp(new THREE.Vector3(camX, camHeight + player.y * 0.3, camZ), 0.12);
  window.APP.camera.lookAt(player.x, player.y + 1.5, player.z);
};

// Обработать ввод (джойстик → направление)
window.APP.getMoveInput = function() {
  let moveX = window.APP.joyVec.x;
  let moveZ = window.APP.joyVec.y;
  const len = Math.hypot(moveX, moveZ);
  if (len > 1) { moveX /= len; moveZ /= len; }
  return { moveX, moveZ, len };
};

// Ресайз
window.addEventListener('resize', () => {
  if (window.APP.camera && window.APP.renderer) {
    window.APP.camera.aspect = window.innerWidth / window.innerHeight;
    window.APP.camera.updateProjectionMatrix();
    window.APP.renderer.setSize(window.innerWidth, window.innerHeight);
  }
});
