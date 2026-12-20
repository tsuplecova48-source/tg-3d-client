// ===== TELEGRAM =====
const tg = window.Telegram?.WebApp;
if (tg) { tg.ready(); tg.expand(); }

// ===== СЕРВЕР =====
const SERVER_URL = 'https://tg-3d-game.onrender.com';
const infoEl = document.getElementById('info');

// ===== THREE.JS СЦЕНА =====
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 30, 80);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// Свет
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.0);
sun.position.set(10, 20, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
scene.add(sun);

// Земля
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshStandardMaterial({ color: 0x4caf50 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Сетка для ориентира
const grid = new THREE.GridHelper(200, 40, 0x2e7d32, 0x2e7d32);
grid.position.y = 0.01;
scene.add(grid);

// Пара деревьев-кубов для атмосферы
for (let i = 0; i < 12; i++) {
  const tree = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 3, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x795548 })
  );
  const angle = (i / 12) * Math.PI * 2;
  tree.position.set(Math.cos(angle) * 25, 1.5, Math.sin(angle) * 25);
  tree.castShadow = true;
  scene.add(tree);
}

// ===== ИГРОК =====
const player = {
  mesh: null,
  x: 0, y: 0, z: 0,
  rotY: 0,
  speed: 6
};

function makePlayerMesh(color) {
  const g = new THREE.Group();
  // тело
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1.6, 0.8),
    new THREE.MeshStandardMaterial({ color })
  );
  body.position.y = 0.8;
  body.castShadow = true;
  g.add(body);
  // голова
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.8, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xffdbac })
  );
  head.position.y = 2.0;
  head.castShadow = true;
  g.add(head);
  return g;
}

// Свой персонаж (синий)
player.mesh = makePlayerMesh(0x2196f3);
scene.add(player.mesh);

// ===== ДРУГИЕ ИГРОКИ =====
const otherPlayers = {}; // id -> mesh

function addOtherPlayer(p) {
  if (otherPlayers[p.id]) return;
  const mesh = makePlayerMesh(p.color || 0xff5722);
  mesh.position.set(p.x, p.y, p.z);
  mesh.rotation.y = p.rotY || 0;
  scene.add(mesh);
  otherPlayers[p.id] = mesh;
}

function removeOtherPlayer(id) {
  if (otherPlayers[id]) {
    scene.remove(otherPlayers[id]);
    delete otherPlayers[id];
  }
}

// ===== SOCKET.IO =====
const socket = io(SERVER_URL, { transports: ['websocket'] });

socket.on('connect', () => {
  infoEl.textContent = '🟢 Онлайн';
  console.log('connected to server');
});

socket.on('disconnect', () => {
  infoEl.textContent = '🔴 Отключён';
});

socket.on('currentPlayers', (players) => {
  Object.values(players).forEach((p) => {
    if (p.id !== socket.id) addOtherPlayer(p);
  });
});

socket.on('newPlayer', (p) => {
  addOtherPlayer(p);
});

socket.on('playerMoved', (p) => {
  const m = otherPlayers[p.id];
  if (m) {
    m.position.set(p.x, p.y, p.z);
    m.rotation.y = p.rotY;
  }
});

socket.on('playerLeft', (id) => {
  removeOtherPlayer(id);
});

// ===== УПРАВЛЕНИЕ: ДЖОЙСТИК =====
const joystick = document.getElementById('joystick');
const stick = document.getElementById('stick');
let joyVec = { x: 0, y: 0 };
let joyActive = false;

function joyStart(e) {
  e.preventDefault();
  joyActive = true;
}
function joyMove(e) {
  if (!joyActive) return;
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
  joyVec.x = dx / max;
  joyVec.y = dy / max;
}
function joyEnd(e) {
  if (e) e.preventDefault();
  joyActive = false;
  joyVec.x = 0; joyVec.y = 0;
  stick.style.left = '50%';
  stick.style.top = '50%';
}

joystick.addEventListener('touchstart', joyStart, { passive: false });
joystick.addEventListener('touchmove', joyMove, { passive: false });
joystick.addEventListener('touchend', joyEnd, { passive: false });
joystick.addEventListener('mousedown', joyStart);
window.addEventListener('mousemove', joyMove);
window.addEventListener('mouseup', joyEnd);

// ===== КЛАВИАТУРА (для теста на компе) =====
const keys = {};
window.addEventListener('keydown', (e) => keys[e.key.toLowerCase()] = true);
window.addEventListener('keyup', (e) => keys[e.key.toLowerCase()] = false);

// ===== ИГРОВОЙ ЦИКЛ =====
const clock = new THREE.Clock();
let lastSent = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  // Ввод
  let moveX = joyVec.x;
  let moveZ = joyVec.y;
  if (keys['w'] || keys['arrowup']) moveZ -= 1;
  if (keys['s'] || keys['arrowdown']) moveZ += 1;
  if (keys['a'] || keys['arrowleft']) moveX -= 1;
  if (keys['d'] || keys['arrowright']) moveX += 1;

  // Нормализация
  const len = Math.hypot(moveX, moveZ);
  if (len > 1) { moveX /= len; moveZ /= len; }

  if (len > 0.05) {
    // Поворот персонажа в сторону движения
    const targetRot = Math.atan2(moveX, moveZ);
    player.rotY = targetRot;
    // Движение
    player.x += moveX * player.speed * dt;
    player.z += moveZ * player.speed * dt;
  }

  // Применяем к мешу
  player.mesh.position.set(player.x, 0, player.z);
  player.mesh.rotation.y = player.rotY;

  // Камера от третьего лица (сзади)
  const camDist = 8;
  const camHeight = 6;
  const camX = player.x - Math.sin(player.rotY) * camDist;
  const camZ = player.z - Math.cos(player.rotY) * camDist;
  camera.position.lerp(new THREE.Vector3(camX, camHeight, camZ), 0.1);
  camera.lookAt(player.x, 1.5, player.z);

  // Отправка позиции на сервер ~20 раз в секунду
  const now = performance.now();
  if (now - lastSent > 50 && socket.connected) {
    socket.emit('move', {
      x: player.x, y: 0, z: player.z, rotY: player.rotY
    });
    lastSent = now;
  }

  renderer.render(scene, camera);
}
animate();

// ===== RESIZE =====
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
