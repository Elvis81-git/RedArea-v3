const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'server.js');
let content = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');

// 1. Replace Map Grid and initial setup (lines 492 to 740 roughly)
// Search target from "const MAP_SIZE = 32;" up to "spawnBoss();" check loop start
const mapSetupSearch = `const MAP_SIZE = 32;
const TILE_SIZE = 64;
const mapGrid = [];
for (let y = 0; y < MAP_SIZE; y++) {
  const row = [];
  for (let x = 0; x < MAP_SIZE; x++) {
    if (x === 0 || x === MAP_SIZE - 1 || y === 0 || y === MAP_SIZE - 1) {
      row.push(1); // boundary walls
    } else if ((x === 10 || x === 22) && (y >= 10 && y <= 22) && y !== 15 && y !== 16) {
      row.push(1); // central building walls
    } else if ((y === 10 || y === 22) && (x >= 10 && x <= 22) && x !== 15 && x !== 16) {
      row.push(1); // central building walls
    } else if (x === 16 && y >= 12 && y <= 20 && y !== 16) {
      row.push(1); // divider inner wall
    } else if (x === 5 && y >= 5 && y <= 9) {
      row.push(1); // top left small obstacles
    } else if (y === 5 && x >= 5 && x <= 9) {
      row.push(1);
    } else if (x === 26 && y >= 22 && y <= 26) {
      row.push(1); // bottom right obstacle
    } else if (y === 26 && x >= 22 && x <= 26) {
      row.push(1);
    } else {
      row.push(0);
    }
  }
  mapGrid.push(row);
}

// Extraction zones (Circles)
const extractions = [
  { id: 'extract_1', x: 128, y: 128, r: 90, name: '撤離點 A (西北)' },
  { id: 'extract_2', x: 1920, y: 1920, r: 90, name: '撤離點 B (東南)' }
];

// Spawn Points
const playerSpawns = [
  { x: 200, y: 1800 },
  { x: 1800, y: 200 },
  { x: 200, y: 1000 },
  { x: 1800, y: 1000 }
];

// Raid active state
const raidPlayers = new Map(); // socket.id -> player state
const bots = [];
const containers = new Map(); // containerId -> container state
let bullets = []; // Bullet lines to broadcast

// Spawning static map containers
// Spawning static map containers
const staticContainers = [
  { id: 'box_w1', name: '武器箱 (中央)', x: 960, y: 800, type: 'weapon_box' },
  { id: 'box_w2', name: '武器箱 (二號)', x: 1200, y: 1200, type: 'weapon_box' },
  { id: 'box_m1', name: '醫療箱 (中央)', x: 1100, y: 800, type: 'med_box' },
  { id: 'box_m2', name: '醫療箱 (二號)', x: 960, y: 1200, type: 'med_box' },
  { id: 'box_s1', name: '物資箱 (西北)', x: 300, y: 300, type: 'supply_box' },
  { id: 'box_s2', name: '物資箱 (東南)', x: 1700, y: 1700, type: 'supply_box' }
];

function getRandomRarity() {
  const roll = Math.random();
  if (roll < 0.005) return 'red';   // 0.5%
  if (roll < 0.04) return 'gold';    // 3.5%
  if (roll < 0.12) return 'blue';    // 8%
  if (roll < 0.30) return 'green';   // 18%
  return 'white';                    // 70%
}

// Populate containers
function populateContainer(c) {
  if (c.isTrashTrap) {
    c.items = [];
    return;
  }
  const items = [];
  const size = 4; // 4x4 containers
  // Randomly distribute items based on type
  if (c.type === 'weapon_box') {
    if (Math.random() < 0.4) {
      const wRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'rifle', rarity: wRarity, x: 0, y: 0, count: 1 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 0, y: 2, count: 40 });
    } else {
      const wRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'pistol', rarity: wRarity, x: 0, y: 0, count: 1 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_9mm', rarity: 'white', x: 2, y: 0, count: 60 });
      if (Math.random() < 0.5) {
        const hRarity = getRandomRarity();
        items.push({ id: 'loot-' + Math.random(), type: 'helmet', rarity: hRarity, x: 0, y: 1, count: 1 });
      }
    }
  } else if (c.type === 'med_box') {
    items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 0, count: 3 });
    if (Math.random() < 0.6) items.push({ id: 'loot-' + Math.random(), type: 'medkit', rarity: 'white', x: 1, y: 0, count: 1 });
    if (Math.random() < 0.5) items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 1, count: 2 });
  } else {
    // Supply Box
    if (Math.random() < 0.4) {
      const aRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'armor_heavy', rarity: aRarity, x: 0, y: 0, count: 1 });
    }
    if (Math.random() < 0.5) {
      const bRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'backpack_small', rarity: bRarity, x: 2, y: 0, count: 1 });
    }
    items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 2, count: 3 });
    items.push({ id: 'loot-' + Math.random(), type: 'ammo_9mm', rarity: 'white', x: 1, y: 2, count: 50 });
  }

  c.items = items;
}

function assignTrashTrap() {
  staticContainers.forEach(box => {
    box.isTrashTrap = false;
    const cur = containers.get(box.id);
    if (cur) cur.isTrashTrap = false;
  });
  const trapIndex = Math.floor(Math.random() * staticContainers.length);
  staticContainers[trapIndex].isTrashTrap = true;
  const trapBoxId = staticContainers[trapIndex].id;
  const trapBox = containers.get(trapBoxId);
  if (trapBox) {
    trapBox.isTrashTrap = true;
    trapBox.items = []; // It's a trap, no other items!
  }
}

staticContainers.forEach(box => {
  populateContainer(box);
  box.cols = 4;
  box.rows = 4;
  containers.set(box.id, box);
});
assignTrashTrap();

// Respawn containers checker
setInterval(() => {
  staticContainers.forEach(box => {
    const cur = containers.get(box.id);
    if (!cur || cur.items.length === 0 || cur.isTrashTrap) {
      populateContainer(box);
      box.cols = 4;
      box.rows = 4;
      containers.set(box.id, box);
    }
  });
  assignTrashTrap();
}, 120000); // refill containers every 2 mins if they are cleared

const candidateBotNames = ['方文奕', '王域魁', '伍益叡', '江東其', '林家豪', '楊翰顯', '潘廷育', '鄭喬澤', '阮聖慧'];
const patrolPaths = [
  // 4 interest waypoints per bot
  [{ x: 960, y: 960 }, { x: 1200, y: 960 }, { x: 1200, y: 1200 }, { x: 960, y: 1200 }], // Center Building
  [{ x: 1600, y: 400 }, { x: 1800, y: 600 }, { x: 1500, y: 800 }, { x: 1400, y: 300 }],  // Top Right
  [{ x: 400, y: 1600 }, { x: 600, y: 1800 }, { x: 800, y: 1500 }, { x: 300, y: 1400 }],  // Bottom Left
  [{ x: 400, y: 400 }, { x: 600, y: 600 }, { x: 500, y: 300 }, { x: 300, y: 700 }],      // Top Left
  [{ x: 960, y: 1600 }, { x: 1400, y: 1600 }, { x: 1400, y: 1800 }, { x: 960, y: 1800 }] // Bottom Center
];

function spawnBot(index) {
  const path = patrolPaths[index];
  const start = path[0];
  const botWeapon = index % 2 === 0 ? 'rifle' : (index % 3 === 0 ? 'shotgun' : 'pistol');
  const randName = 'BOT-' + candidateBotNames[Math.floor(Math.random() * candidateBotNames.length)];
  return {
    id: 'bot-' + index + '-' + Math.random(),
    name: randName,
    botIndex: index,
    isBoss: false,
    x: start.x,
    y: start.y,
    vx: 0,
    vy: 0,
    angle: 0,
    health: 100,
    maxHealth: 100,
    weaponType: botWeapon,
    state: 'patrol', // patrol, chase, wait
    patrolPath: path,
    currentWaypointIndex: 0,
    chaseTarget: null,
    lastKnownTargetPos: null,
    waitTimer: 0,
    shootCooldown: 0,
    speed: 4.0
  };
}

for (let i = 0; i < 5; i++) {
  bots.push(spawnBot(i));
}

// Respawn dead bots
function handleBotRespawn(index) {
  setTimeout(() => {
    bots[index] = spawnBot(index);
  }, 15000); // respawn after 15s
}

// BOSS spawning states
let bossAlive = false;
let bossRespawnAllowed = true;

function spawnBoss() {
  const spawn = playerSpawns[Math.floor(Math.random() * playerSpawns.length)] || { x: 960, y: 960 };
  const boss = {
    id: 'boss-' + Math.random(),
    name: 'BOSS-潘誼',
    isBoss: true,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    angle: 0,
    health: 300,
    maxHealth: 300,
    weaponType: 'shotgun',
    state: 'patrol',
    patrolPath: patrolPaths[0], // Patrols center building area
    currentWaypointIndex: 0,
    chaseTarget: null,
    lastKnownTargetPos: null,
    waitTimer: 0,
    shootCooldown: 0,
    speed: 6.5, // slightly slower than player (7.65 ~ 9.0)
    equipped: {
      armor: { type: 'armor_heavy', rarity: 'red' },
      helmet: { type: 'helmet', rarity: 'red' },
      backpack: { type: 'backpack_small', rarity: 'red', items: [] }
    }
  };
  bots.push(boss);
  bossAlive = true;
  io.emit('error_msg', { message: '隱藏BOSS已現身，請各位玩家注意' });
  console.log('BOSS-潘誼 spawned at:', spawn.x, spawn.y);
}

// Check every 30 seconds if we should spawn the Boss
setInterval(() => {
  if (!bossAlive && bossRespawnAllowed && raidPlayers.size > 0) {
    if (Math.random() < 0.3) {
      spawnBoss();
    }
  }
}, 30000);`;

const mapSetupReplacement = `const MAP_SIZE = 32;
const TILE_SIZE = 64;
const mapGrid = [];
for (let y = 0; y < MAP_SIZE; y++) {
  const row = [];
  for (let x = 0; x < MAP_SIZE; x++) {
    if (x === 0 || x === MAP_SIZE - 1 || y === 0 || y === MAP_SIZE - 1) {
      row.push(1); // boundary walls
    } else if ((x === 10 || x === 22) && (y >= 10 && y <= 22) && y !== 15 && y !== 16) {
      row.push(1); // central building walls
    } else if ((y === 10 || y === 22) && (x >= 10 && x <= 22) && x !== 15 && x !== 16) {
      row.push(1); // central building walls
    } else if (x === 16 && y >= 12 && y <= 20 && y !== 16) {
      row.push(1); // divider inner wall
    } else if (x === 5 && y >= 5 && y <= 9) {
      row.push(1); // top left small obstacles
    } else if (y === 5 && x >= 5 && x <= 9) {
      row.push(1);
    } else if (x === 26 && y >= 22 && y <= 26) {
      row.push(1); // bottom right obstacle
    } else if (y === 26 && x >= 22 && x <= 26) {
      row.push(1);
    } else {
      row.push(0);
    }
  }
  mapGrid.push(row);
}

// Map 2 setup (48x48)
const MAP_SIZE_2 = 48;
const mapGrid2 = [];
for (let y = 0; y < MAP_SIZE_2; y++) {
  const row = [];
  for (let x = 0; x < MAP_SIZE_2; x++) {
    if (x === 0 || x === MAP_SIZE_2 - 1 || y === 0 || y === MAP_SIZE_2 - 1) {
      row.push(1); // boundary walls
    } else if ((x === 18 || x === 30) && (y >= 18 && y <= 30) && y !== 24 && y !== 25) {
      row.push(1); // center arena walls
    } else if ((y === 18 || y === 30) && (x >= 18 && x <= 30) && x !== 24 && x !== 25) {
      row.push(1); // center arena walls
    } else if (x === 10 && y >= 10 && y <= 38 && y % 8 !== 0) {
      row.push(1); // some vertical barrier columns
    } else if (x === 38 && y >= 10 && y <= 38 && y % 8 !== 0) {
      row.push(1);
    } else if (y === 10 && x >= 10 && x <= 38 && x % 8 !== 0) {
      row.push(1);
    } else if (y === 38 && x >= 10 && x <= 38 && x % 8 !== 0) {
      row.push(1);
    } else {
      row.push(0);
    }
  }
  mapGrid2.push(row);
}

const playerSpawns = [
  { x: 200, y: 1800 },
  { x: 1800, y: 200 },
  { x: 200, y: 1000 },
  { x: 1800, y: 1000 }
];

const raids = {
  map1: {
    mapId: 'map1',
    name: '普通戰區',
    grid: mapGrid,
    gridSize: 32,
    extractions: [
      { id: 'extract_1', x: 128, y: 128, r: 90, name: '撤離點 A (西北)' },
      { id: 'extract_2', x: 1920, y: 1920, r: 90, name: '撤離點 B (東南)' }
    ],
    playerSpawns: playerSpawns,
    bots: [],
    containers: new Map(),
    bullets: [],
    staticContainers: [
      { id: 'box_w1', name: '武器箱 (中央)', x: 960, y: 800, type: 'weapon_box', cols: 4, rows: 4 },
      { id: 'box_w2', name: '武器箱 (二號)', x: 1200, y: 1200, type: 'weapon_box', cols: 4, rows: 4 },
      { id: 'box_m1', name: '醫療箱 (中央)', x: 1100, y: 800, type: 'med_box', cols: 4, rows: 4 },
      { id: 'box_m2', name: '醫療箱 (二號)', x: 960, y: 1200, type: 'med_box', cols: 4, rows: 4 },
      { id: 'box_s1', name: '物資箱 (西北)', x: 300, y: 300, type: 'supply_box', cols: 4, rows: 4 },
      { id: 'box_s2', name: '物資箱 (東南)', x: 1700, y: 1700, type: 'supply_box', cols: 4, rows: 4 }
    ],
    bossAlive: false,
    bossRespawnAllowed: true
  },
  map2: {
    mapId: 'map2',
    name: '中心撤離戰區',
    grid: mapGrid2,
    gridSize: 48,
    extractions: [
      { id: 'extract_center', x: 1536, y: 1536, r: 120, name: '中心撤離點' }
    ],
    playerSpawns: [
      { x: 300, y: 300 },
      { x: 2700, y: 300 },
      { x: 300, y: 2700 },
      { x: 2700, y: 2700 },
      { x: 1536, y: 300 },
      { x: 1536, y: 2700 },
      { x: 300, y: 1536 },
      { x: 2700, y: 1536 }
    ],
    bots: [],
    containers: new Map(),
    bullets: [],
    staticContainers: [
      { id: 'box2_w1', name: '機密武器箱 (中心西)', x: 1300, y: 1536, type: 'weapon_box', cols: 4, rows: 4 },
      { id: 'box2_w2', name: '機密武器箱 (中心東)', x: 1772, y: 1536, type: 'weapon_box', cols: 4, rows: 4 },
      { id: 'box2_m1', name: '特規醫療箱 (中心北)', x: 1536, y: 1300, type: 'med_box', cols: 4, rows: 4 },
      { id: 'box2_m2', name: '特規醫療箱 (中心南)', x: 1536, y: 1772, type: 'med_box', cols: 4, rows: 4 },
      { id: 'box2_s1', name: '高階物資箱 (西北)', x: 600, y: 600, type: 'supply_box', cols: 4, rows: 4 },
      { id: 'box2_s2', name: '高階物資箱 (東北)', x: 2400, y: 600, type: 'supply_box', cols: 4, rows: 4 },
      { id: 'box2_s3', name: '高階物資箱 (西南)', x: 600, y: 2400, type: 'supply_box', cols: 4, rows: 4 },
      { id: 'box2_s4', name: '高階物資箱 (東南)', x: 2400, y: 2400, type: 'supply_box', cols: 4, rows: 4 }
    ],
    bossAlive: false,
    bossRespawnAllowed: true
  }
};

const raidPlayers = new Map(); // socket.id -> player state

function getRandomRarity() {
  const roll = Math.random();
  if (roll < 0.005) return 'red';   // 0.5%
  if (roll < 0.04) return 'gold';    // 3.5%
  if (roll < 0.12) return 'blue';    // 8%
  if (roll < 0.30) return 'green';   // 18%
  return 'white';                    // 70%
}

// Populate containers
function populateContainer(c) {
  if (c.isTrashTrap) {
    c.items = [];
    return;
  }
  const items = [];
  const size = 4; // 4x4 containers
  // Randomly distribute items based on type
  if (c.type === 'weapon_box') {
    if (Math.random() < 0.1) {
      // 10% chance to drop machine gun
      items.push({ id: 'loot-' + Math.random(), type: 'machine_gun', rarity: 'red', x: 0, y: 0, count: 1, ammoCount: 150 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 0, y: 2, count: 60 });
    } else if (Math.random() < 0.4) {
      const wRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'rifle', rarity: wRarity, x: 0, y: 0, count: 1 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 0, y: 2, count: 40 });
    } else {
      const wRarity = getRandomRarity();
      items.push({ id: 'loot-' + Math.random(), type: 'pistol', rarity: wRarity, x: 0, y: 0, count: 1 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_9mm', rarity: 'white', x: 2, y: 0, count: 60 });
      if (Math.random() < 0.5) {
        const hRarity = getRandomRarity();
        items.push({ id: 'loot-' + Math.random(), type: 'helmet', rarity: hRarity, x: 0, y: 1, count: 1 });
      }
    }
  } else if (c.type === 'med_box') {
    items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 0, count: 3 });
    if (Math.random() < 0.6) items.push({ id: 'loot-' + Math.random(), type: 'medkit', rarity: 'white', x: 1, y: 0, count: 1 });
    if (Math.random() < 0.5) items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 1, count: 2 });
  } else {
    // Supply Box
    if (Math.random() < 0.05) {
      // 5% chance to drop machine gun
      items.push({ id: 'loot-' + Math.random(), type: 'machine_gun', rarity: 'red', x: 0, y: 0, count: 1, ammoCount: 150 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 0, y: 2, count: 60 });
    } else {
      if (Math.random() < 0.4) {
        const aRarity = getRandomRarity();
        items.push({ id: 'loot-' + Math.random(), type: 'armor_heavy', rarity: aRarity, x: 0, y: 0, count: 1 });
      }
      if (Math.random() < 0.5) {
        const bRarity = getRandomRarity();
        items.push({ id: 'loot-' + Math.random(), type: 'backpack_small', rarity: bRarity, x: 2, y: 0, count: 1 });
      }
      items.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 0, y: 2, count: 3 });
      items.push({ id: 'loot-' + Math.random(), type: 'ammo_9mm', rarity: 'white', x: 1, y: 2, count: 50 });
    }
  }

  c.items = items;
}

function assignTrashTrap(mapId) {
  const raid = raids[mapId];
  if (!raid) return;
  raid.staticContainers.forEach(box => {
    box.isTrashTrap = false;
    const cur = raid.containers.get(box.id);
    if (cur) cur.isTrashTrap = false;
  });
  const trapIndex = Math.floor(Math.random() * raid.staticContainers.length);
  raid.staticContainers[trapIndex].isTrashTrap = true;
  const trapBoxId = raid.staticContainers[trapIndex].id;
  const trapBox = raid.containers.get(trapBoxId);
  if (trapBox) {
    trapBox.isTrashTrap = true;
    trapBox.items = []; // It's a trap, no other items!
  }
}

// Initial population of static containers and trap assignments
['map1', 'map2'].forEach(mapId => {
  const raid = raids[mapId];
  raid.staticContainers.forEach(box => {
    const containerState = {
      id: box.id,
      name: box.name,
      x: box.x,
      y: box.y,
      type: box.type,
      cols: box.cols,
      rows: box.rows,
      items: []
    };
    populateContainer(containerState);
    raid.containers.set(box.id, containerState);
  });
  assignTrashTrap(mapId);
});

// Refill static containers every 2 mins
setInterval(() => {
  ['map1', 'map2'].forEach(mapId => {
    const raid = raids[mapId];
    raid.staticContainers.forEach(box => {
      const cur = raid.containers.get(box.id);
      if (!cur || cur.items.length === 0 || cur.isTrashTrap) {
        const containerState = {
          id: box.id,
          name: box.name,
          x: box.x,
          y: box.y,
          type: box.type,
          cols: box.cols,
          rows: box.rows,
          items: []
        };
        populateContainer(containerState);
        raid.containers.set(box.id, containerState);
      }
    });
    assignTrashTrap(mapId);
  });
}, 120000);

const candidateBotNames = ['方文奕', '王域魁', '伍益叡', '江東其', '林家豪', '楊翰顯', '潘廷育', '鄭喬澤', '阮聖慧'];
const patrolPaths = [
  // 4 interest waypoints per bot
  [{ x: 960, y: 960 }, { x: 1200, y: 960 }, { x: 1200, y: 1200 }, { x: 960, y: 1200 }], // Center Building
  [{ x: 1600, y: 400 }, { x: 1800, y: 600 }, { x: 1500, y: 800 }, { x: 1400, y: 300 }],  // Top Right
  [{ x: 400, y: 1600 }, { x: 600, y: 1800 }, { x: 800, y: 1500 }, { x: 300, y: 1400 }],  // Bottom Left
  [{ x: 400, y: 400 }, { x: 600, y: 600 }, { x: 500, y: 300 }, { x: 300, y: 700 }],      // Top Left
  [{ x: 960, y: 1600 }, { x: 1400, y: 1600 }, { x: 1400, y: 1800 }, { x: 960, y: 1800 }] // Bottom Center
];

// Map 2 patrol paths (for 48x48 layout)
const patrolPaths2 = [
  [{ x: 1536, y: 1200 }, { x: 1800, y: 1536 }, { x: 1536, y: 1800 }, { x: 1200, y: 1536 }], // around center arena
  [{ x: 600, y: 600 }, { x: 1200, y: 600 }, { x: 1200, y: 1200 }, { x: 600, y: 1200 }], // Top Left sector
  [{ x: 1876, y: 600 }, { x: 2476, y: 600 }, { x: 2476, y: 1200 }, { x: 1876, y: 1200 }], // Top Right sector
  [{ x: 600, y: 1876 }, { x: 1200, y: 1876 }, { x: 1200, y: 2476 }, { x: 600, y: 2476 }], // Bottom Left sector
  [{ x: 1876, y: 1876 }, { x: 2476, y: 1876 }, { x: 2476, y: 2476 }, { x: 1876, y: 2476 }] // Bottom Right sector
];

function spawnBot(index, mapId) {
  if (mapId === 'map2') {
    const path = patrolPaths2[index % patrolPaths2.length];
    const start = path[0];
    const botWeapon = index % 2 === 0 ? 'machine_gun' : (index % 3 === 0 ? 'rifle' : 'shotgun');
    const candidateBotNames2 = ['朱東林', '余東鴻', '李翊豪', '林羿進', '張庭祐', '鄭琮諺', '陳芯鈴', '戴芝菱', '蘇紋欣'];
    const randName = 'BOT-' + candidateBotNames2[Math.floor(Math.random() * candidateBotNames2.length)];
    return {
      id: 'bot-2-' + index + '-' + Math.random(),
      name: randName,
      botIndex: index,
      mapId: 'map2',
      isBoss: false,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      angle: 0,
      health: 200, // double health
      maxHealth: 200,
      weaponType: botWeapon,
      state: 'patrol',
      patrolPath: path,
      currentWaypointIndex: 0,
      chaseTarget: null,
      lastKnownTargetPos: null,
      waitTimer: 0,
      shootCooldown: 0,
      speed: 8.0, // double speed
      equipped: {
        armor: { type: 'armor_heavy', rarity: getRandomRarity() },
        helmet: { type: 'helmet', rarity: getRandomRarity() }
      }
    };
  } else {
    // Map 1 bot
    const path = patrolPaths[index % patrolPaths.length];
    const start = path[0];
    const botWeapon = index % 2 === 0 ? 'rifle' : (index % 3 === 0 ? 'shotgun' : 'pistol');
    const randName = 'BOT-' + candidateBotNames[Math.floor(Math.random() * candidateBotNames.length)];
    return {
      id: 'bot-1-' + index + '-' + Math.random(),
      name: randName,
      botIndex: index,
      mapId: 'map1',
      isBoss: false,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      angle: 0,
      health: 100,
      maxHealth: 100,
      weaponType: botWeapon,
      state: 'patrol',
      patrolPath: path,
      currentWaypointIndex: 0,
      chaseTarget: null,
      lastKnownTargetPos: null,
      waitTimer: 0,
      shootCooldown: 0,
      speed: 4.0
    };
  }
}

// Initialize Map 1 bots
for (let i = 0; i < 5; i++) {
  raids.map1.bots.push(spawnBot(i, 'map1'));
}

// Initialize Map 2 bots
for (let i = 0; i < 5; i++) {
  raids.map2.bots.push(spawnBot(i, 'map2'));
}

function spawnBoss1() {
  const spawn = playerSpawns[Math.floor(Math.random() * playerSpawns.length)] || { x: 960, y: 960 };
  const boss = {
    id: 'boss-pan-' + Math.random(),
    name: 'BOSS-潘誼',
    isBoss: true,
    mapId: 'map1',
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    angle: 0,
    health: 300,
    maxHealth: 300,
    weaponType: 'shotgun',
    state: 'patrol',
    patrolPath: patrolPaths[0], // Patrols center building area
    currentWaypointIndex: 0,
    chaseTarget: null,
    lastKnownTargetPos: null,
    waitTimer: 0,
    shootCooldown: 0,
    speed: 6.5,
    equipped: {
      armor: { type: 'armor_heavy', rarity: 'red' },
      helmet: { type: 'helmet', rarity: 'red' },
      backpack: { type: 'backpack_small', rarity: 'red', items: [] }
    }
  };
  raids.map1.bots.push(boss);
  raids.map1.bossAlive = true;
  io.to('map1').emit('error_msg', { message: '隱藏BOSS已現身，請各位玩家注意' });
  console.log('BOSS-潘誼 spawned at:', spawn.x, spawn.y);
}

function spawnBoss2() {
  const boss = {
    id: 'boss-hong-' + Math.random(),
    name: 'BOSS-洪偉能',
    isBoss: true,
    mapId: 'map2',
    x: 1536,
    y: 1536,
    vx: 0,
    vy: 0,
    angle: 0,
    health: 600,
    maxHealth: 600,
    weaponType: 'machine_gun',
    state: 'patrol',
    patrolPath: patrolPaths2[0], // Patrols center arena
    currentWaypointIndex: 0,
    chaseTarget: null,
    lastKnownTargetPos: null,
    waitTimer: 0,
    shootCooldown: 0,
    speed: 7.0, // fast boss chase speed
    equipped: {
      armor: { type: 'armor_heavy', rarity: 'red' },
      helmet: { type: 'helmet', rarity: 'red' },
      backpack: { type: 'backpack_small', rarity: 'red', items: [] }
    }
  };
  raids.map2.bots.push(boss);
  raids.map2.bossAlive = true;
  io.to('map2').emit('error_msg', { message: '⚠️ BOSS-洪偉能 已出現在中心區域，撤離點已被鎖定！' });
  console.log('BOSS-洪偉能 spawned at center of Map 2');
}

// Spawn Map 2 Boss immediately
spawnBoss2();

// Check every 30 seconds if we should spawn BOSS-潘誼 on Map 1
setInterval(() => {
  if (!raids.map1.bossAlive && raids.map1.bossRespawnAllowed) {
    let map1PlayersCount = 0;
    raidPlayers.forEach(p => {
      if (p.mapId === 'map1') map1PlayersCount++;
    });
    if (map1PlayersCount > 0 && Math.random() < 0.3) {
      spawnBoss1();
    }
  }
}, 30000);`;

// 2. Replace checkTileCollision & raycast (lines 743 to 818)
const collisionSearch = `function checkTileCollision(x, y, r) {
  const minTileX = Math.floor((x - r) / TILE_SIZE);
  const maxTileX = Math.floor((x + r) / TILE_SIZE);
  const minTileY = Math.floor((y - r) / TILE_SIZE);
  const maxTileY = Math.floor((y + r) / TILE_SIZE);

  let collisionOccurred = false;
  let newX = x;
  let newY = y;

  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      if (tx >= 0 && tx < MAP_SIZE && ty >= 0 && ty < MAP_SIZE) {
        if (mapGrid[ty][tx] === 1) {
          // Find closest point on wall AABB
          const closestX = Math.max(tx * TILE_SIZE, Math.min(newX, (tx + 1) * TILE_SIZE));
          const closestY = Math.max(ty * TILE_SIZE, Math.min(newY, (ty + 1) * TILE_SIZE));
          
          const dx = newX - closestX;
          const dy = newY - closestY;
          const dist = Math.sqrt(dx*dx + dy*dy);
          
          if (dist < r) {
            collisionOccurred = true;
            if (dist === 0) {
              // Center is exactly inside, push away
              newX += r;
            } else {
              const overlap = r - dist;
              newX += (dx / dist) * overlap;
              newY += (dy / dist) * overlap;
            }
          }
        }
      }
    }
  }

  return { collision: collisionOccurred, x: newX, y: newY };
}

// Raycasting function for Line of Sight and instant Hitscan Bullets
function raycast(x1, y1, x2, y2) {
  // Simple DDA (Digital Differential Analysis) to step along ray and check walls
  const dx = x2 - x1;
  const dy = y2 - y1;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) return { hit: false, x: x1, y: y1 };

  const xInc = dx / steps;
  const yInc = dy / steps;

  let cx = x1;
  let cy = y1;

  for (let i = 0; i <= steps; i++) {
    const tx = Math.floor(cx / TILE_SIZE);
    const ty = Math.floor(cy / TILE_SIZE);

    if (tx < 0 || tx >= MAP_SIZE || ty < 0 || ty >= MAP_SIZE) {
      return { hit: true, x: cx, y: cy }; // out of bounds
    }

    if (mapGrid[ty][tx] === 1) {
      return { hit: true, x: cx, y: cy }; // hit wall
    }

    // Step further
    if (i < steps) {
      cx += xInc;
      cy += yInc;
    }
  }

  return { hit: false, x: x2, y: y2 };
}`;

const collisionReplacement = `function checkTileCollision(mapId, x, y, r) {
  const raid = raids[mapId] || raids.map1;
  const grid = raid.grid;
  const size = raid.gridSize;

  const minTileX = Math.floor((x - r) / TILE_SIZE);
  const maxTileX = Math.floor((x + r) / TILE_SIZE);
  const minTileY = Math.floor((y - r) / TILE_SIZE);
  const maxTileY = Math.floor((y + r) / TILE_SIZE);

  let collisionOccurred = false;
  let newX = x;
  let newY = y;

  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      if (tx >= 0 && tx < size && ty >= 0 && ty < size) {
        if (grid[ty][tx] === 1) {
          // Find closest point on wall AABB
          const closestX = Math.max(tx * TILE_SIZE, Math.min(newX, (tx + 1) * TILE_SIZE));
          const closestY = Math.max(ty * TILE_SIZE, Math.min(newY, (ty + 1) * TILE_SIZE));
          
          const dx = newX - closestX;
          const dy = newY - closestY;
          const dist = Math.sqrt(dx*dx + dy*dy);
          
          if (dist < r) {
            collisionOccurred = true;
            if (dist === 0) {
              // Center is exactly inside, push away
              newX += r;
            } else {
              const overlap = r - dist;
              newX += (dx / dist) * overlap;
              newY += (dy / dist) * overlap;
            }
          }
        }
      }
    }
  }

  return { collision: collisionOccurred, x: newX, y: newY };
}

// Raycasting function for Line of Sight and instant Hitscan Bullets
function raycast(mapId, x1, y1, x2, y2) {
  const raid = raids[mapId] || raids.map1;
  const grid = raid.grid;
  const size = raid.gridSize;

  // Simple DDA (Digital Differential Analysis) to step along ray and check walls
  const dx = x2 - x1;
  const dy = y2 - y1;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) return { hit: false, x: x1, y: y1 };

  const xInc = dx / steps;
  const yInc = dy / steps;

  let cx = x1;
  let cy = y1;

  for (let i = 0; i <= steps; i++) {
    const tx = Math.floor(cx / TILE_SIZE);
    const ty = Math.floor(cy / TILE_SIZE);

    if (tx < 0 || tx >= size || ty < 0 || ty >= size) {
      return { hit: true, x: cx, y: cy }; // out of bounds
    }

    if (grid[ty][tx] === 1) {
      return { hit: true, x: cx, y: cy }; // hit wall
    }

    // Step further
    if (i < steps) {
      cx += xInc;
      cy += yInc;
    }
  }

  return { hit: false, x: x2, y: y2 };
}`;

// 3. Replace tick loop (lines 958 to 1327)
const tickSearch = `function tick() {
  const now = Date.now();

  // 1. Process Bullets (clear old tracer lines)
  bullets = bullets.filter(b => now - b.createdAt < 200);

  // Cleanup empty dropped containers
  containers.forEach((c, cId) => {
    if (cId.startsWith('dropped-') && (!c.items || c.items.length === 0)) {
      containers.delete(cId);
    }
  });

  // 2. Update Players (Active inside raid)
  raidPlayers.forEach((p, socketId) => {
    if (p.health <= 0) return;

    // Movement: Server side update and slide collision
    if (p.vx !== 0 || p.vy !== 0) {
      const speedMult = p.speed;
      p.x += p.vx * speedMult;
      p.y += p.vy * speedMult;

      const res = checkTileCollision(p.x, p.y, 20); // player size: 20px
      p.x = res.x;
      p.y = res.y;
    }

    // Interrupted checks for action timers
    if (p.vx !== 0 || p.vy !== 0) {
      // Searching container gets cancelled on movement
      if (p.searchingContainerId) {
        p.searchingContainerId = null;
        p.searchTimer = 0;
        p.socket.emit('action_cancelled', { reason: '移動中斷開箱' });
      }
    }

    // Reloading action tick
    if (p.reloading) {
      p.reloadTimer -= 50;
      if (p.reloadTimer <= 0) {
        p.reloading = false;
        // Refill magazine completed (p.ammoCount was already updated in player_reload)
        p.socket.emit('reload_complete', { ammoCount: p.ammoCount });
      }
    }

    // Healing action tick
    if (p.usingMed) {
      p.medTimer -= 50;
      if (p.medTimer <= 0) {
        p.usingMed = false;
        const itemInfo = ITEMS[p.medType];
        if (itemInfo) {
          p.health = Math.min(100, p.health + itemInfo.heal);
          p.socket.emit('heal_complete', { health: p.health });
        }
      }
    }

    // Container searching countdown
    if (p.searchingContainerId) {
      p.searchTimer -= 50;
      if (p.searchTimer <= 0) {
        const cId = p.searchingContainerId;
        p.searchingContainerId = null;
        p.searchTimer = 0;
        const c = containers.get(cId);
        if (c) {
          if (c.isTrashTrap) {
            const trashType = Math.random() < 0.5 ? 'trash_jiang' : 'trash_yang';
            const trashName = trashType === 'trash_jiang' ? '江東其的垃圾' : '楊翰顯的垃圾';

            if (!p.equipped.backpack) {
              p.equipped.backpack = { type: null, items: [] };
            }
            const dims = getPlayerBagDimensions(p.equipped, p.level);
            const bpCols = dims.cols;
            const bpRows = dims.rows;
            const bpItems = p.equipped.backpack.items || [];

            const fullGrid = Array(bpRows).fill(null).map(() => Array(bpCols).fill(false));
            for (const it of bpItems) {
              const itInfo = ITEMS[it.type];
              if (!itInfo) continue;
              for (let r = 0; r < itInfo.height; r++) {
                for (let c = 0; c < itInfo.width; c++) {
                  const gy = it.y + r;
                  const gx = it.x + c;
                  if (gy >= 0 && gy < bpRows && gx >= 0 && gx < bpCols) {
                    fullGrid[gy][gx] = true;
                  }
                }
              }
            }

            for (let y = 0; y < bpRows; y++) {
              for (let x = 0; x < bpCols; x++) {
                if (!fullGrid[y][x]) {
                  bpItems.push({
                    id: 'trash-' + Math.random(),
                    type: trashType,
                    x: x,
                    y: y,
                    count: 1
                  });
                }
              }
            }

            p.equipped.backpack.items = bpItems;

            containers.delete(cId);

            p.socket.emit('unequip_success', { equipped: p.equipped });
            p.socket.emit('error_msg', { message: \\\`⚠️ 你觸發了垃圾陷阱箱！背包已被 \\\${trashName} 塞滿！\\\` });
            p.socket.emit('container_closed');
            
            let questsChanged = false;
            if (p.quests) {
              p.quests = p.quests.map(q => {
                if (q.id === 'search_boxes' && q.progress < q.target) {
                  q.progress++;
                  questsChanged = true;
                }
                return q;
              });
            }
            if (questsChanged) {
              db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
                JSON.stringify(p.quests),
                p.userId
              );
              p.socket.emit('quests_updated', { quests: p.quests });
            }
            return;
          }

          // Increment quest progress for search_boxes
          let questsChanged = false;
          if (p.quests) {
            p.quests = p.quests.map(q => {
              if (q.id === 'search_boxes' && q.progress < q.target) {
                q.progress++;
                questsChanged = true;
              }
              return q;
            });
          }
          if (questsChanged) {
            db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
              JSON.stringify(p.quests),
              p.userId
            );
            p.socket.emit('quests_updated', { quests: p.quests });
          }

          p.socket.emit('container_opened', {
            containerId: cId,
            name: c.name,
            type: c.type,
            items: c.items,
            cols: c.cols || 4,
            rows: c.rows || 4
          });
        }
      }
    }

    // Extraction processing
    let insideExtraction = false;
    let currentExtract = null;
    extractions.forEach(zone => {
      const dx = p.x - zone.x;
      const dy = p.y - zone.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist <= zone.r) {
        insideExtraction = true;
        currentExtract = zone;
      }
    });

    if (insideExtraction) {
      p.extracting = true;
      p.extractTimer -= 0.05; // decrement 50ms (0.05s)
      if (p.extractTimer <= 0) {
        // Player successfully extracted!
        handleExtraction(socketId, p);
      }
    } else {
      p.extracting = false;
      p.extractTimer = 10.0; // reset to 10s
    }
  });

  // 3. Update AI Bots
  bots.forEach((bot, botIndex) => {
    if (bot.health <= 0) return;

    if (bot.shootCooldown > 0) bot.shootCooldown -= 50;

    // Detect players within radius 400px and clear Line of Sight
    let targetPlayer = null;
    let targetDist = Infinity;
    raidPlayers.forEach((p, socketId) => {
      if (p.health <= 0) return;
      const dx = p.x - bot.x;
      const dy = p.y - bot.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < 400 && dist < targetDist) {
        // check line of sight
        const check = raycast(bot.x, bot.y, p.x, p.y);
        if (!check.hit) {
          targetPlayer = { id: socketId, x: p.x, y: p.y };
          targetDist = dist;
        }
      }
    });

    // Bot State Machine
    if (bot.state === 'patrol') {
      if (targetPlayer) {
        bot.state = 'chase';
        bot.chaseTarget = targetPlayer.id;
      } else {
        // Move towards current patrol waypoint
        const wp = bot.patrolPath[bot.currentWaypointIndex];
        const dx = wp.x - bot.x;
        const dy = wp.y - bot.y;
        const dist = Math.sqrt(dx*dx + dy*dy);

        if (dist <= 15) {
          // Switch waypoint
          bot.currentWaypointIndex = (bot.currentWaypointIndex + 1) % bot.patrolPath.length;
        } else {
          // Move towards it
          bot.angle = Math.atan2(dy, dx);
          bot.vx = Math.cos(bot.angle);
          bot.vy = Math.sin(bot.angle);
          bot.x += bot.vx * bot.speed;
          bot.y += bot.vy * bot.speed;
          
          const res = checkTileCollision(bot.x, bot.y, 20);
          bot.x = res.x;
          bot.y = res.y;
        }
      }
    } else if (bot.state === 'chase') {
      // Find chase target
      const p = raidPlayers.get(bot.chaseTarget);
      if (!p || p.health <= 0) {
        // Target lost or died
        bot.state = 'patrol';
        bot.chaseTarget = null;
      } else {
        const dx = p.x - bot.x;
        const dy = p.y - bot.y;
        const dist = Math.sqrt(dx*dx + dy*dy);

        // Check visual line of sight
        const check = raycast(bot.x, bot.y, p.x, p.y);
        if (check.hit) {
          // lost visual, go to last known spot
          bot.state = 'wait';
          bot.lastKnownTargetPos = { x: p.x, y: p.y };
          bot.waitTimer = 3000; // wait 3s
          bot.chaseTarget = null;
        } else {
          bot.angle = Math.atan2(dy, dx);
          bot.lastKnownTargetPos = { x: p.x, y: p.y };

          if (dist > 200) {
            // keep moving close
            bot.vx = Math.cos(bot.angle);
            bot.vy = Math.sin(bot.angle);
            bot.x += bot.vx * bot.speed;
            bot.y += bot.vy * bot.speed;
            
            const res = checkTileCollision(bot.x, bot.y, 20);
            bot.x = res.x;
            bot.y = res.y;
          } else {
            // stop moving and shoot
            bot.vx = 0;
            bot.vy = 0;
            if (bot.shootCooldown <= 0) {
              botShoot(bot, p);
            }
          }
        }
      }
    } else if (bot.state === 'wait') {
      bot.vx = 0;
      bot.vy = 0;
      if (targetPlayer) {
        bot.state = 'chase';
        bot.chaseTarget = targetPlayer.id;
      } else {
        bot.waitTimer -= 50;
        if (bot.waitTimer <= 0) {
          bot.state = 'patrol';
        } else if (bot.lastKnownTargetPos) {
          // Move towards last known position
          const dx = bot.lastKnownTargetPos.x - bot.x;
          const dy = bot.lastKnownTargetPos.y - bot.y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist > 15) {
            bot.angle = Math.atan2(dy, dx);
            bot.x += Math.cos(bot.angle) * bot.speed;
            bot.y += Math.sin(bot.angle) * bot.speed;
            const res = checkTileCollision(bot.x, bot.y, 20);
            bot.x = res.x;
            bot.y = res.y;
          }
        }
      }
    }
  });

  // 4. Broadcast update package to clients
  const pList = [];
  raidPlayers.forEach((p, socketId) => {
    pList.push({
      id: socketId,
      username: p.username,
      x: p.x,
      y: p.y,
      angle: p.angle,
      health: p.health,
      maxHealth: p.maxHealth,
      reloading: p.reloading,
      usingMed: p.usingMed,
      searching: !!p.searchingContainerId,
      extracting: p.extracting,
      extractTimer: Math.ceil(p.extractTimer)
    });
  });

  const bList = bots.map(b => ({
    id: b.id,
    name: b.name,
    x: b.x,
    y: b.y,
    angle: b.angle,
    health: b.health,
    maxHealth: b.maxHealth,
    state: b.state
  })).filter(b => b.health > 0);

  const containerList = Array.from(containers.values()).map(c => ({
    id: c.id,
    name: c.name,
    x: c.x,
    y: c.y,
    type: c.type,
    isCorpse: !!c.isCorpse
  }));

  io.emit('raid_update', {
    players: pList,
    bots: bList,
    containers: containerList,
    bullets: bullets
  });
}

// Trigger loop
setInterval(tick, 50);`;

const tickReplacement = `function tick() {
  const now = Date.now();

  // 1. Process Bullets and Containers for each map
  for (const mapId of ['map1', 'map2']) {
    const raid = raids[mapId];
    
    // Process bullets (clear old tracer lines)
    raid.bullets = raid.bullets.filter(b => now - b.createdAt < 200);

    // Cleanup empty dropped containers
    raid.containers.forEach((c, cId) => {
      if (cId.startsWith('dropped-') && (!c.items || c.items.length === 0)) {
        raid.containers.delete(cId);
      }
    });
  }

  // 2. Update Players (Active inside raid)
  raidPlayers.forEach((p, socketId) => {
    if (p.health <= 0) return;
    const raid = raids[p.mapId];

    // Movement: Server side update and slide collision
    if (p.vx !== 0 || p.vy !== 0) {
      const speedMult = p.speed;
      p.x += p.vx * speedMult;
      p.y += p.vy * speedMult;

      const res = checkTileCollision(p.mapId, p.x, p.y, 20); // player size: 20px
      p.x = res.x;
      p.y = res.y;
    }

    // Interrupted checks for action timers
    if (p.vx !== 0 || p.vy !== 0) {
      // Searching container gets cancelled on movement
      if (p.searchingContainerId) {
        p.searchingContainerId = null;
        p.searchTimer = 0;
        p.socket.emit('action_cancelled', { reason: '移動中斷開箱' });
      }
    }

    // Reloading action tick
    if (p.reloading) {
      p.reloadTimer -= 50;
      if (p.reloadTimer <= 0) {
        p.reloading = false;
        // Refill magazine completed (p.ammoCount was already updated in player_reload)
        p.socket.emit('reload_complete', { ammoCount: p.ammoCount });
      }
    }

    // Healing action tick
    if (p.usingMed) {
      p.medTimer -= 50;
      if (p.medTimer <= 0) {
        p.usingMed = false;
        const itemInfo = ITEMS[p.medType];
        if (itemInfo) {
          p.health = Math.min(100, p.health + itemInfo.heal);
          p.socket.emit('heal_complete', { health: p.health });
        }
      }
    }

    // Container searching countdown
    if (p.searchingContainerId) {
      p.searchTimer -= 50;
      if (p.searchTimer <= 0) {
        const cId = p.searchingContainerId;
        p.searchingContainerId = null;
        p.searchTimer = 0;
        const c = raid.containers.get(cId);
        if (c) {
          if (c.isTrashTrap) {
            const trashType = Math.random() < 0.5 ? 'trash_jiang' : 'trash_yang';
            const trashName = trashType === 'trash_jiang' ? '江東其的垃圾' : '楊翰顯的垃圾';

            if (!p.equipped.backpack) {
              p.equipped.backpack = { type: null, items: [] };
            }
            const dims = getPlayerBagDimensions(p.equipped, p.level);
            const bpCols = dims.cols;
            const bpRows = dims.rows;
            const bpItems = p.equipped.backpack.items || [];

            const fullGrid = Array(bpRows).fill(null).map(() => Array(bpCols).fill(false));
            for (const it of bpItems) {
              const itInfo = ITEMS[it.type];
              if (!itInfo) continue;
              for (let r = 0; r < itInfo.height; r++) {
                for (let c = 0; c < itInfo.width; c++) {
                  const gy = it.y + r;
                  const gx = it.x + c;
                  if (gy >= 0 && gy < bpRows && gx >= 0 && gx < bpCols) {
                    fullGrid[gy][gx] = true;
                  }
                }
              }
            }

            for (let y = 0; y < bpRows; y++) {
              for (let x = 0; x < bpCols; x++) {
                if (!fullGrid[y][x]) {
                  bpItems.push({
                    id: 'trash-' + Math.random(),
                    type: trashType,
                    x: x,
                    y: y,
                    count: 1
                  });
                }
              }
            }

            p.equipped.backpack.items = bpItems;

            raid.containers.delete(cId);

            p.socket.emit('unequip_success', { equipped: p.equipped });
            p.socket.emit('error_msg', { message: \`⚠️ 你觸發了垃圾陷阱箱！背包已被 \${trashName} 塞滿！\` });
            p.socket.emit('container_closed');
            
            let questsChanged = false;
            if (p.quests) {
              p.quests = p.quests.map(q => {
                if (q.id === 'search_boxes' && q.progress < q.target) {
                  q.progress++;
                  questsChanged = true;
                }
                return q;
              });
            }
            if (questsChanged) {
              db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
                JSON.stringify(p.quests),
                p.userId
              );
              p.socket.emit('quests_updated', { quests: p.quests });
            }
            return;
          }

          // Increment quest progress for search_boxes
          let questsChanged = false;
          if (p.quests) {
            p.quests = p.quests.map(q => {
              if (q.id === 'search_boxes' && q.progress < q.target) {
                q.progress++;
                questsChanged = true;
              }
              return q;
            });
          }
          if (questsChanged) {
            db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
              JSON.stringify(p.quests),
              p.userId
            );
            p.socket.emit('quests_updated', { quests: p.quests });
          }

          p.socket.emit('container_opened', {
            containerId: cId,
            name: c.name,
            type: c.type,
            items: c.items,
            cols: c.cols || 4,
            rows: c.rows || 4
          });
        }
      }
    }

    // Extraction processing
    let insideExtraction = false;
    let currentExtract = null;
    raid.extractions.forEach(zone => {
      const dx = p.x - zone.x;
      const dy = p.y - zone.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist <= zone.r) {
        insideExtraction = true;
        currentExtract = zone;
      }
    });

    if (insideExtraction) {
      const isBossHongAlive = raid.bots.some(b => b.name === 'BOSS-洪偉能' && b.health > 0);
      if (p.mapId === 'map2' && isBossHongAlive) {
        p.extracting = false;
        p.extractTimer = 10.0;
        if (!p.lastExtractBlockedTime || now - p.lastExtractBlockedTime > 3000) {
          p.socket.emit('error_msg', { message: '⚠️ 必須擊敗 BOSS-洪偉能 才能啟用中心撤離點！' });
          p.lastExtractBlockedTime = now;
        }
      } else {
        p.extracting = true;
        p.extractTimer -= 0.05; // decrement 50ms
        if (p.extractTimer <= 0) {
          handleExtraction(p.mapId, socketId, p);
        }
      }
    } else {
      p.extracting = false;
      p.extractTimer = 10.0;
    }
  });

  // 3. Update AI Bots for each map
  for (const mapId of ['map1', 'map2']) {
    const raid = raids[mapId];
    
    raid.bots.forEach((bot) => {
      if (bot.health <= 0) return;

      if (bot.shootCooldown > 0) bot.shootCooldown -= 50;

      // Detect players within radius 400px on the same map and clear Line of Sight
      let targetPlayer = null;
      let targetDist = Infinity;
      raidPlayers.forEach((p, socketId) => {
        if (p.mapId !== mapId) return;
        if (p.health <= 0) return;
        const dx = p.x - bot.x;
        const dy = p.y - bot.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < 400 && dist < targetDist) {
          // check line of sight
          const check = raycast(mapId, bot.x, bot.y, p.x, p.y);
          if (!check.hit) {
            targetPlayer = { id: socketId, x: p.x, y: p.y };
            targetDist = dist;
          }
        }
      });

      // Bot State Machine
      if (bot.state === 'patrol') {
        if (targetPlayer) {
          bot.state = 'chase';
          bot.chaseTarget = targetPlayer.id;
        } else {
          // Move towards current patrol waypoint
          const wp = bot.patrolPath[bot.currentWaypointIndex % bot.patrolPath.length];
          const dx = wp.x - bot.x;
          const dy = wp.y - bot.y;
          const dist = Math.sqrt(dx*dx + dy*dy);

          if (dist <= 15) {
            // Switch waypoint
            bot.currentWaypointIndex = (bot.currentWaypointIndex + 1) % bot.patrolPath.length;
          } else {
            // Move towards it
            bot.angle = Math.atan2(dy, dx);
            bot.vx = Math.cos(bot.angle);
            bot.vy = Math.sin(bot.angle);
            bot.x += bot.vx * bot.speed;
            bot.y += bot.vy * bot.speed;
            
            const res = checkTileCollision(mapId, bot.x, bot.y, 20);
            bot.x = res.x;
            bot.y = res.y;
          }
        }
      } else if (bot.state === 'chase') {
        // Find chase target
        const p = raidPlayers.get(bot.chaseTarget);
        if (!p || p.health <= 0 || p.mapId !== mapId) {
          // Target lost, died, or changed map
          bot.state = 'patrol';
          bot.chaseTarget = null;
        } else {
          const dx = p.x - bot.x;
          const dy = p.y - bot.y;
          const dist = Math.sqrt(dx*dx + dy*dy);

          // Check visual line of sight
          const check = raycast(mapId, bot.x, bot.y, p.x, p.y);
          
          if (bot.name === 'BOSS-洪偉能') {
            // Permanent chase: ignores visual loss, but still checks it to shoot
            bot.angle = Math.atan2(dy, dx);
            bot.lastKnownTargetPos = { x: p.x, y: p.y };

            if (dist > 150) {
              bot.vx = Math.cos(bot.angle);
              bot.vy = Math.sin(bot.angle);
              bot.x += bot.vx * bot.speed;
              bot.y += bot.vy * bot.speed;
              
              const res = checkTileCollision(mapId, bot.x, bot.y, 20);
              bot.x = res.x;
              bot.y = res.y;
            } else {
              bot.vx = 0;
              bot.vy = 0;
            }

            if (!check.hit && bot.shootCooldown <= 0) {
              botShoot(mapId, bot, p);
            }
          } else {
            // Normal bot chase behavior
            if (check.hit) {
              // lost visual, go to last known spot
              bot.state = 'wait';
              bot.lastKnownTargetPos = { x: p.x, y: p.y };
              bot.waitTimer = 3000; // wait 3s
              bot.chaseTarget = null;
            } else {
              bot.angle = Math.atan2(dy, dx);
              bot.lastKnownTargetPos = { x: p.x, y: p.y };

              if (dist > 200) {
                // keep moving close
                bot.vx = Math.cos(bot.angle);
                bot.vy = Math.sin(bot.angle);
                bot.x += bot.vx * bot.speed;
                bot.y += bot.vy * bot.speed;
                
                const res = checkTileCollision(mapId, bot.x, bot.y, 20);
                bot.x = res.x;
                bot.y = res.y;
              } else {
                // stop moving and shoot
                bot.vx = 0;
                bot.vy = 0;
                if (bot.shootCooldown <= 0) {
                  botShoot(mapId, bot, p);
                }
              }
            }
          }
        }
      } else if (bot.state === 'wait') {
        bot.vx = 0;
        bot.vy = 0;
        if (targetPlayer) {
          bot.state = 'chase';
          bot.chaseTarget = targetPlayer.id;
        } else {
          bot.waitTimer -= 50;
          if (bot.waitTimer <= 0) {
            bot.state = 'patrol';
          } else if (bot.lastKnownTargetPos) {
            // Move towards last known position
            const dx = bot.lastKnownTargetPos.x - bot.x;
            const dy = bot.lastKnownTargetPos.y - bot.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist > 15) {
              bot.angle = Math.atan2(dy, dx);
              bot.x += Math.cos(bot.angle) * bot.speed;
              bot.y += Math.sin(bot.angle) * bot.speed;
              const res = checkTileCollision(mapId, bot.x, bot.y, 20);
              bot.x = res.x;
              bot.y = res.y;
            }
          }
        }
      }
    });
  }

  // 4. Broadcast map-specific update package to clients in that room
  for (const mapId of ['map1', 'map2']) {
    const raid = raids[mapId];

    const pList = [];
    raidPlayers.forEach((p, socketId) => {
      if (p.mapId !== mapId) return;
      pList.push({
        id: socketId,
        username: p.username,
        x: p.x,
        y: p.y,
        angle: p.angle,
        health: p.health,
        maxHealth: p.maxHealth,
        reloading: p.reloading,
        usingMed: p.usingMed,
        searching: !!p.searchingContainerId,
        extracting: p.extracting,
        extractTimer: Math.ceil(p.extractTimer)
      });
    });

    const bList = raid.bots.map(b => ({
      id: b.id,
      name: b.name,
      x: b.x,
      y: b.y,
      angle: b.angle,
      health: b.health,
      maxHealth: b.maxHealth,
      state: b.state
    })).filter(b => b.health > 0);

    const containerList = Array.from(raid.containers.values()).map(c => ({
      id: c.id,
      name: c.name,
      x: c.x,
      y: c.y,
      type: c.type,
      isCorpse: !!c.isCorpse
    }));

    io.to(mapId).emit('raid_update', {
      players: pList,
      bots: bList,
      containers: containerList,
      bullets: raid.bullets
    });
  }
}

// Trigger loop
setInterval(tick, 50);`;

// 4. Replace executeShoot, botShoot, applyDamage, handlePlayerDeath, handleBotDeath, handleExtraction, getKillerName (lines 1331 to 1887)
const combatSearch = `function executeShoot(shooterX, shooterY, angle, weaponType, sourceId, isBot = false) {
  const wInfo = ITEMS[weaponType];
  if (!wInfo) return;

  const now = Date.now();
  const range = 600;

  // Calculate damage using quality stats
  let damage = wInfo.baseDamage;
  const shooterPlayer = raidPlayers.get(sourceId);
  if (shooterPlayer && shooterPlayer.equipped && shooterPlayer.equipped.weapon) {
    const stats = getItemStats(shooterPlayer.equipped.weapon);
    if (stats) damage = stats.baseDamage;
  } else {
    const shooterBot = bots.find(b => b.id === sourceId);
    if (shooterBot) {
      const rarity = shooterBot.isBoss ? 'gold' : 'white';
      const stats = getItemStats({ type: shooterBot.weaponType, rarity: rarity });
      if (stats) damage = stats.baseDamage;
    }
  }

  // Medals damage bonus: permanent +1 damage per medal owned
  if (shooterPlayer) {
    damage += (shooterPlayer.medal_count || 0);
  }

  if (weaponType === 'shotgun') {
    // Shotgun fires 6 pellets spread in a sector
    const pellets = 6;
    for (let i = 0; i < pellets; i++) {
      const spreadAngle = angle + (Math.random() - 0.5) * 0.3;
      const exTarget = shooterX + Math.cos(spreadAngle) * range;
      const eyTarget = shooterY + Math.sin(spreadAngle) * range;

      // 1. Raycast wall collision
      const wallHit = raycast(shooterX, shooterY, exTarget, eyTarget);
      let hitEndpointX = wallHit.x;
      let hitEndpointY = wallHit.y;

      // 2. Check intersections with players & bots
      let closestHit = null;
      let closestDist = Infinity;
      let targetHitType = null; // 'player' or 'bot'
      let targetObj = null;

      // Check players
      raidPlayers.forEach((p, sId) => {
        if (sId === sourceId) return; // cannot shoot self
        if (p.health <= 0) return;
        const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, p.x, p.y, 20);
        if (intersect && intersect.dist < closestDist) {
          closestDist = intersect.dist;
          closestHit = intersect;
          targetHitType = 'player';
          targetObj = { id: sId, ref: p };
        }
      });

      // Check bots
      bots.forEach((b) => {
        if (b.id === sourceId) return;
        if (b.health <= 0) return;
        const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, b.x, b.y, 20);
        if (intersect && intersect.dist < closestDist) {
          closestDist = intersect.dist;
          closestHit = intersect;
          targetHitType = 'bot';
          targetObj = b;
        }
      });

      if (closestHit) {
        hitEndpointX = closestHit.x;
        hitEndpointY = closestHit.y;
        // Apply Damage
        applyDamage(targetObj, targetHitType, damage, sourceId);
      }

      bullets.push({
        id: 'b-' + Math.random(),
        sx: shooterX,
        sy: shooterY,
        ex: hitEndpointX,
        ey: hitEndpointY,
        weapon: 'shotgun',
        createdAt: now
      });
    }
  } else {
    // Rifle or Pistol single shot
    const exTarget = shooterX + Math.cos(angle) * range;
    const eyTarget = shooterY + Math.sin(angle) * range;

    const wallHit = raycast(shooterX, shooterY, exTarget, eyTarget);
    let hitEndpointX = wallHit.x;
    let hitEndpointY = wallHit.y;

    let closestHit = null;
    let closestDist = Infinity;
    let targetHitType = null;
    let targetObj = null;

    // Check players
    raidPlayers.forEach((p, sId) => {
      if (sId === sourceId) return;
      if (p.health <= 0) return;
      const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, p.x, p.y, 20);
      if (intersect && intersect.dist < closestDist) {
        closestDist = intersect.dist;
        closestHit = intersect;
        targetHitType = 'player';
        targetObj = { id: sId, ref: p };
      }
    });

    // Check bots
    bots.forEach((b) => {
      if (b.id === sourceId) return;
      if (b.health <= 0) return;
      const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, b.x, b.y, 20);
      if (intersect && intersect.dist < closestDist) {
        closestDist = intersect.dist;
        closestHit = intersect;
        targetHitType = 'bot';
        targetObj = b;
      }
    });

    if (closestHit) {
      hitEndpointX = closestHit.x;
      hitEndpointY = closestHit.y;
      applyDamage(targetObj, targetHitType, damage, sourceId);
    }

    bullets.push({
      id: 'b-' + Math.random(),
      sx: shooterX,
      sy: shooterY,
      ex: hitEndpointX,
      ey: hitEndpointY,
      weapon: weaponType,
      createdAt: now
    });
  }
}

// Bot Shooting implementation
function botShoot(bot, player) {
  bot.shootCooldown = bot.weaponType === 'rifle' ? 1200 : (bot.weaponType === 'shotgun' ? 2000 : 1500);
  // Perform shoot raycast
  executeShoot(bot.x, bot.y, bot.angle, bot.weaponType, bot.id, true);
}

// Apply Damage accounting for Helmets and Armors
function applyDamage(target, targetType, baseDamage, sourceId) {
  let finalDamage = baseDamage;

  if (targetType === 'player') {
    const p = target.ref;
    // Calculate Reduction
    let mult = 1.0;
    if (p.equipped.armor) {
      const stats = getItemStats(p.equipped.armor);
      const red = stats ? (stats.reduction || 0) : 0;
      mult *= (1 - red);
    }
    if (p.equipped.helmet) {
      const stats = getItemStats(p.equipped.helmet);
      const red = stats ? (stats.reduction || 0) : 0;
      mult *= (1 - red);
    }
    finalDamage = Math.round(baseDamage * mult);
    p.health -= finalDamage;

    // Degrade durability of armor and helmet
    let armorBroken = false;
    let helmetBroken = false;

    if (p.equipped.armor) {
      const stats = getItemStats(p.equipped.armor);
      const dec = Math.max(1, Math.ceil(finalDamage * 0.15));
      if (p.equipped.armor.durability !== undefined) {
        p.equipped.armor.durability = Math.max(0, p.equipped.armor.durability - dec);
      } else if (stats && stats.maxDurability) {
        p.equipped.armor.durability = Math.max(0, stats.maxDurability - dec);
      }
      if (p.equipped.armor.durability <= 0) {
        p.equipped.armor = null;
        armorBroken = true;
      }
    }

    if (p.equipped.helmet) {
      const stats = getItemStats(p.equipped.helmet);
      const dec = Math.max(1, Math.ceil(finalDamage * 0.10));
      if (p.equipped.helmet.durability !== undefined) {
        p.equipped.helmet.durability = Math.max(0, p.equipped.helmet.durability - dec);
      } else if (stats && stats.maxDurability) {
        p.equipped.helmet.durability = Math.max(0, stats.maxDurability - dec);
      }
      if (p.equipped.helmet.durability <= 0) {
        p.equipped.helmet = null;
        helmetBroken = true;
      }
    }

    if (armorBroken || helmetBroken) {
      p.socket.emit('unequip_success', { equipped: p.equipped });
      if (armorBroken && helmetBroken) {
        p.socket.emit('error_msg', { message: '你的防彈衣與頭盔皆已損壞消失！' });
      } else if (armorBroken) {
        p.socket.emit('error_msg', { message: '你的防彈衣已損壞消失！' });
      } else if (helmetBroken) {
        p.socket.emit('error_msg', { message: '你的防彈頭盔已損壞消失！' });
      }
    }

    // Trigger action interrupt upon damage
    if (p.searchingContainerId) {
      p.searchingContainerId = null;
      p.searchTimer = 0;
      p.socket.emit('action_cancelled', { reason: '受傷中斷開箱' });
    }
    if (p.usingMed) {
      p.usingMed = false;
      p.socket.emit('action_cancelled', { reason: '受傷中斷治療' });
    }

    p.socket.emit('damaged', { health: p.health, damage: finalDamage });

    if (p.health <= 0) {
      handlePlayerDeath(target.id, p, sourceId);
    }
  } else if (targetType === 'bot') {
    const b = target;
    let mult = 1.0;
    if (b.equipped) {
      if (b.equipped.armor) {
        const stats = getItemStats(b.equipped.armor);
        const red = stats ? (stats.reduction || 0) : 0;
        mult *= (1 - red);
      }
      if (b.equipped.helmet) {
        const stats = getItemStats(b.equipped.helmet);
        const red = stats ? (stats.reduction || 0) : 0;
        mult *= (1 - red);
      }
      finalDamage = Math.round(baseDamage * mult);

      // Degrade bot durability of armor and helmet
      if (b.equipped.armor) {
        const stats = getItemStats(b.equipped.armor);
        const dec = Math.max(1, Math.ceil(finalDamage * 0.15));
        if (b.equipped.armor.durability !== undefined) {
          b.equipped.armor.durability = Math.max(0, b.equipped.armor.durability - dec);
        } else if (stats && stats.maxDurability) {
          b.equipped.armor.durability = Math.max(0, stats.maxDurability - dec);
        }
        if (b.equipped.armor.durability <= 0) {
          b.equipped.armor = null;
        }
      }
      if (b.equipped.helmet) {
        const stats = getItemStats(b.equipped.helmet);
        const dec = Math.max(1, Math.ceil(finalDamage * 0.10));
        if (b.equipped.helmet.durability !== undefined) {
          b.equipped.helmet.durability = Math.max(0, b.equipped.helmet.durability - dec);
        } else if (stats && stats.maxDurability) {
          b.equipped.helmet.durability = Math.max(0, stats.maxDurability - dec);
        }
        if (b.equipped.helmet.durability <= 0) {
          b.equipped.helmet = null;
        }
      }
    } else {
      // Bots have standard flat reduction of 10% for simplicity
      finalDamage = Math.round(baseDamage * 0.9);
    }
    b.health -= finalDamage;
    
    // Switch bot state to chase the attacker if it's a player
    const attackerPlayer = raidPlayers.get(sourceId);
    if (attackerPlayer && b.health > 0) {
      b.state = 'chase';
      b.chaseTarget = sourceId;
    }

    if (b.health <= 0) {
      handleBotDeath(b, sourceId);
    }
  }
}

// ----------------------------------------------------
// Death & Extraction Processing
// ----------------------------------------------------
function handlePlayerDeath(socketId, p, killerId) {
  console.log(\`Player \${p.username} was killed in-raid.\`);

  // Update quests progress for killer if killer is player
  if (killerId) {
    const killer = raidPlayers.get(killerId);
    if (killer && killer.quests) {
      let questsChanged = false;
      killer.quests = killer.quests.map(q => {
        if (q.id === 'kill_players' && q.progress < q.target) {
          q.progress++;
          questsChanged = true;
        }
        return q;
      });
      if (questsChanged) {
        db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
          JSON.stringify(killer.quests),
          killer.userId
        );
        killer.socket.emit('quests_updated', { quests: killer.quests });
      }
    }
  }
  
  // 1. Pack inventory items and spawn corpse loot box
  const corpseId = 'corpse-' + socketId + '-' + Date.now();
  const corpse = {
    id: corpseId,
    name: \`\${p.username} 的屍體\`,
    x: p.x,
    y: p.y,
    type: 'corpse',
    isCorpse: true,
    cols: 6,
    rows: 6,
    items: []
  };

  // Pack equipped gear + backpack items
  packItemsIntoCorpse(p.equipped, p.stash, corpse.items);
  containers.set(corpseId, corpse);

  // Remove corpse after 30 seconds
  setTimeout(() => {
    containers.delete(corpseId);
    raidPlayers.forEach(player => {
      if (player.searchingContainerId === corpseId) {
        player.searchingContainerId = null;
        player.socket.emit('container_closed');
      }
    });
  }, 30000);

  // 2. Wipe player equipped gear and save to db (Lost all gear!)
  const isTrash = (item) => item && ITEMS[item.type] && ITEMS[item.type].type === 'trash';
  const updatedEquipped = {
    helmet: isTrash(p.equipped.helmet) ? p.equipped.helmet : null,
    armor: isTrash(p.equipped.armor) ? p.equipped.armor : null,
    weapon: isTrash(p.equipped.weapon) ? p.equipped.weapon : null,
    pocket1: isTrash(p.equipped.pocket1) ? p.equipped.pocket1 : null,
    pocket2: isTrash(p.equipped.pocket2) ? p.equipped.pocket2 : null,
    ammo: isTrash(p.equipped.ammo) ? p.equipped.ammo : null,
    quick1: isTrash(p.equipped.quick1) ? p.equipped.quick1 : null,
    quick2: isTrash(p.equipped.quick2) ? p.equipped.quick2 : null,
    quick3: isTrash(p.equipped.quick3) ? p.equipped.quick3 : null,
    quick4: isTrash(p.equipped.quick4) ? p.equipped.quick4 : null,
    quick5: isTrash(p.equipped.quick5) ? p.equipped.quick5 : null,
    backpack: null
  };

  if (p.equipped.backpack) {
    const hasTrash = p.equipped.backpack.items && p.equipped.backpack.items.some(it => isTrash(it));
    if (hasTrash) {
      updatedEquipped.backpack = {
        ...p.equipped.backpack,
        items: p.equipped.backpack.items.filter(it => isTrash(it))
      };
    }
  }

  try {
    updateUserStash.run(
      JSON.stringify(p.stash),
      JSON.stringify(updatedEquipped),
      p.cash, // Keep cash
      p.xp,   // Keep xp
      p.level,
      1,      // deployed_after_relief = 1
      p.userId
    );
  } catch (err) {
    console.error('Error updating player death DB:', err.message);
  }

  // 3. Emit died event and remove player from active match
  p.socket.emit('raid_died', { killerName: getKillerName(killerId) });
  raidPlayers.delete(socketId);
}

function handleBotDeath(bot, killerId) {
  console.log(\`Bot \${bot.name} was killed.\`);

  // Update quests progress for killer if killer is player
  if (killerId) {
    const killer = raidPlayers.get(killerId);
    if (killer && killer.quests) {
      let questsChanged = false;
      killer.quests = killer.quests.map(q => {
        if (bot.isBoss) {
          if (q.id === 'kill_boss' && q.progress < q.target) {
            q.progress++;
            questsChanged = true;
          }
        } else {
          if (q.id === 'kill_bots' && q.progress < q.target) {
            q.progress++;
            questsChanged = true;
          }
        }
        return q;
      });
      if (questsChanged) {
        db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
          JSON.stringify(killer.quests),
          killer.userId
        );
        killer.socket.emit('quests_updated', { quests: killer.quests });
      }
    }
  }
  
  // Spawn corpse loot box
  const corpseId = 'corpse-bot-' + Date.now();
  const corpse = {
    id: corpseId,
    name: \`\${bot.name} 的屍體\`,
    x: bot.x,
    y: bot.y,
    type: 'corpse',
    isCorpse: true,
    cols: bot.isBoss ? 6 : 4,
    rows: bot.isBoss ? 6 : 4,
    items: []
  };

  // Fill bot corpse with random loot
  const lootItems = [];
  if (bot.isBoss) {
    // Boss drops: Gold shotgun (4x1), Red heavy armor (2x2), Red helmet (2x2), Red backpack (2x2), and 12G ammo
    lootItems.push({ id: 'loot-' + Math.random(), type: 'shotgun', rarity: 'gold', x: 0, y: 0, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'armor_heavy', rarity: 'red', x: 0, y: 1, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'helmet', rarity: 'red', x: 2, y: 1, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'backpack_small', rarity: 'red', x: 4, y: 1, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_12g', rarity: 'white', x: 0, y: 3, count: 30 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_12g', rarity: 'white', x: 1, y: 3, count: 30 });
    lootItems.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 2, y: 3, count: 3 });
  } else {
    const botRarity = getRandomRarity();
    const wInfo = ITEMS[bot.weaponType];
    const ammoType = wInfo ? (wInfo.ammoType || 'ammo_9mm') : 'ammo_9mm';

    lootItems.push({ id: 'loot-' + Math.random(), type: bot.weaponType, rarity: botRarity, x: 0, y: 0, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: ammoType, rarity: 'white', x: 0, y: 1, count: 30 });
    if (Math.random() < 0.4) {
      lootItems.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 2, y: 0, count: 2 });
    }
  }
  corpse.items = lootItems;
  containers.set(corpseId, corpse);

  // Delete bot corpse after 30 seconds
  setTimeout(() => {
    containers.delete(corpseId);
    raidPlayers.forEach(player => {
      if (player.searchingContainerId === corpseId) {
        player.searchingContainerId = null;
        player.socket.emit('container_closed');
      }
    });
  }, 30000);

  // Reward XP to killer
  const killer = raidPlayers.get(killerId);
  if (killer) {
    killer.xp += 150;
    // Check level up (every 1000 XP)
    const oldLvl = killer.level;
    killer.level = Math.floor(killer.xp / 1000) + 1;
    killer.socket.emit('xp_gained', { xp: 150, level: killer.level, levelUp: killer.level > oldLvl });
  }

  // Respawn bot scheduler
  if (bot.isBoss) {
    const idx = bots.findIndex(b => b.id === bot.id);
    if (idx !== -1) {
      bots.splice(idx, 1);
    }
    bossAlive = false;
    bossRespawnAllowed = false;
    // Cooldown of 90 seconds before Boss can spawn again
    setTimeout(() => {
      bossRespawnAllowed = true;
    }, 90000);
  } else {
    if (bot.botIndex !== undefined && bot.botIndex !== null) {
      handleBotRespawn(bot.botIndex);
    }
  }
}

function handleExtraction(socketId, p) {
  console.log(\`Player \${p.username} extracted successfully!\`);

  // Update quests progress for extract_success
  let questsChanged = false;
  if (p.quests) {
    p.quests = p.quests.map(q => {
      if (q.id === 'extract_success' && q.progress < q.target) {
        q.progress++;
        questsChanged = true;
      }
      return q;
    });
  }

  // 1. Player brought back everything equipped
  // Update DB with current equipped items and stash items
  try {
    updateUserStash.run(
      JSON.stringify(p.stash),
      JSON.stringify(p.equipped),
      p.cash,
      p.xp + 300, // Reward XP for extraction
      Math.floor((p.xp + 300) / 1000) + 1,
      1,          // deployed_after_relief = 1
      p.userId
    );
    if (questsChanged) {
      db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
        JSON.stringify(p.quests),
        p.userId
      );
    }
  } catch (err) {
    console.error('Error saving extraction state:', err.message);
  }

  p.socket.emit('raid_extracted', { xpGained: 300 });
  raidPlayers.delete(socketId);
}

function getKillerName(id) {
  const p = raidPlayers.get(id);
  if (p) return p.username;
  const bot = bots.find(b => b.id === id);
  if (bot) return bot.name;
  return '未知威脅';
}`;

const combatReplacement = `function executeShoot(mapId, shooterX, shooterY, angle, weaponType, sourceId, isBot = false) {
  const wInfo = ITEMS[weaponType];
  if (!wInfo) return;

  const raid = raids[mapId];
  if (!raid) return;

  const now = Date.now();
  const range = 600;

  // Calculate damage using quality stats
  let damage = wInfo.baseDamage;
  const shooterPlayer = raidPlayers.get(sourceId);
  if (shooterPlayer && shooterPlayer.equipped && shooterPlayer.equipped.weapon) {
    const stats = getItemStats(shooterPlayer.equipped.weapon);
    if (stats) damage = stats.baseDamage;
  } else {
    const shooterBot = raid.bots.find(b => b.id === sourceId);
    if (shooterBot) {
      const rarity = shooterBot.isBoss ? 'gold' : 'white';
      const stats = getItemStats({ type: shooterBot.weaponType, rarity: rarity });
      if (stats) damage = stats.baseDamage;
    }
  }

  // Medals damage bonus: permanent +1 damage per medal owned
  if (shooterPlayer) {
    damage += (shooterPlayer.medal_count || 0);
  }

  if (weaponType === 'shotgun') {
    // Shotgun fires 6 pellets spread in a sector
    const pellets = 6;
    for (let i = 0; i < pellets; i++) {
      const spreadAngle = angle + (Math.random() - 0.5) * 0.3;
      const exTarget = shooterX + Math.cos(spreadAngle) * range;
      const eyTarget = shooterY + Math.sin(spreadAngle) * range;

      // 1. Raycast wall collision
      const wallHit = raycast(mapId, shooterX, shooterY, exTarget, eyTarget);
      let hitEndpointX = wallHit.x;
      let hitEndpointY = wallHit.y;

      // 2. Check intersections with players & bots
      let closestHit = null;
      let closestDist = Infinity;
      let targetHitType = null; // 'player' or 'bot'
      let targetObj = null;

      // Check players on the same map
      raidPlayers.forEach((p, sId) => {
        if (p.mapId !== mapId) return;
        if (sId === sourceId) return; // cannot shoot self
        if (p.health <= 0) return;
        const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, p.x, p.y, 20);
        if (intersect && intersect.dist < closestDist) {
          closestDist = intersect.dist;
          closestHit = intersect;
          targetHitType = 'player';
          targetObj = { id: sId, ref: p };
        }
      });

      // Check bots on the same map
      raid.bots.forEach((b) => {
        if (b.id === sourceId) return;
        if (b.health <= 0) return;
        const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, b.x, b.y, 20);
        if (intersect && intersect.dist < closestDist) {
          closestDist = intersect.dist;
          closestHit = intersect;
          targetHitType = 'bot';
          targetObj = b;
        }
      });

      if (closestHit) {
        hitEndpointX = closestHit.x;
        hitEndpointY = closestHit.y;
        // Apply Damage
        applyDamage(mapId, targetObj, targetHitType, damage, sourceId);
      }

      raid.bullets.push({
        id: 'b-' + Math.random(),
        sx: shooterX,
        sy: shooterY,
        ex: hitEndpointX,
        ey: hitEndpointY,
        weapon: 'shotgun',
        createdAt: now
      });
    }
  } else {
    // Rifle or Pistol single shot
    const exTarget = shooterX + Math.cos(angle) * range;
    const eyTarget = shooterY + Math.sin(angle) * range;

    const wallHit = raycast(mapId, shooterX, shooterY, exTarget, eyTarget);
    let hitEndpointX = wallHit.x;
    let hitEndpointY = wallHit.y;

    let closestHit = null;
    let closestDist = Infinity;
    let targetHitType = null;
    let targetObj = null;

    // Check players
    raidPlayers.forEach((p, sId) => {
      if (p.mapId !== mapId) return;
      if (sId === sourceId) return;
      if (p.health <= 0) return;
      const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, p.x, p.y, 20);
      if (intersect && intersect.dist < closestDist) {
        closestDist = intersect.dist;
        closestHit = intersect;
        targetHitType = 'player';
        targetObj = { id: sId, ref: p };
      }
    });

    // Check bots
    raid.bots.forEach((b) => {
      if (b.id === sourceId) return;
      if (b.health <= 0) return;
      const intersect = rayCircleIntersection(shooterX, shooterY, hitEndpointX, hitEndpointY, b.x, b.y, 20);
      if (intersect && intersect.dist < closestDist) {
        closestDist = intersect.dist;
        closestHit = intersect;
        targetHitType = 'bot';
        targetObj = b;
      }
    });

    if (closestHit) {
      hitEndpointX = closestHit.x;
      hitEndpointY = closestHit.y;
      applyDamage(mapId, targetObj, targetHitType, damage, sourceId);
    }

    raid.bullets.push({
      id: 'b-' + Math.random(),
      sx: shooterX,
      sy: shooterY,
      ex: hitEndpointX,
      ey: hitEndpointY,
      weapon: weaponType,
      createdAt: now
    });
  }
}

// Bot Shooting implementation
function botShoot(mapId, bot, player) {
  bot.shootCooldown = bot.weaponType === 'rifle' ? 1200 : (bot.weaponType === 'shotgun' ? 2000 : (bot.weaponType === 'machine_gun' ? 300 : 1500)); // boss/elite firing rate challenge
  // Perform shoot raycast
  executeShoot(mapId, bot.x, bot.y, bot.angle, bot.weaponType, bot.id, true);
}

// Apply Damage accounting for Helmets and Armors
function applyDamage(mapId, target, targetType, baseDamage, sourceId) {
  let finalDamage = baseDamage;

  if (targetType === 'player') {
    const p = target.ref;
    // Calculate Reduction
    let mult = 1.0;
    if (p.equipped.armor) {
      const stats = getItemStats(p.equipped.armor);
      const red = stats ? (stats.reduction || 0) : 0;
      mult *= (1 - red);
    }
    if (p.equipped.helmet) {
      const stats = getItemStats(p.equipped.helmet);
      const red = stats ? (stats.reduction || 0) : 0;
      mult *= (1 - red);
    }
    finalDamage = Math.round(baseDamage * mult);
    p.health -= finalDamage;

    // Degrade durability of armor and helmet
    let armorBroken = false;
    let helmetBroken = false;

    if (p.equipped.armor) {
      const stats = getItemStats(p.equipped.armor);
      const dec = Math.max(1, Math.ceil(finalDamage * 0.15));
      if (p.equipped.armor.durability !== undefined) {
        p.equipped.armor.durability = Math.max(0, p.equipped.armor.durability - dec);
      } else if (stats && stats.maxDurability) {
        p.equipped.armor.durability = Math.max(0, stats.maxDurability - dec);
      }
      if (p.equipped.armor.durability <= 0) {
        p.equipped.armor = null;
        armorBroken = true;
      }
    }

    if (p.equipped.helmet) {
      const stats = getItemStats(p.equipped.helmet);
      const dec = Math.max(1, Math.ceil(finalDamage * 0.10));
      if (p.equipped.helmet.durability !== undefined) {
        p.equipped.helmet.durability = Math.max(0, p.equipped.helmet.durability - dec);
      } else if (stats && stats.maxDurability) {
        p.equipped.helmet.durability = Math.max(0, stats.maxDurability - dec);
      }
      if (p.equipped.helmet.durability <= 0) {
        p.equipped.helmet = null;
        helmetBroken = true;
      }
    }

    if (armorBroken || helmetBroken) {
      p.socket.emit('unequip_success', { equipped: p.equipped });
      if (armorBroken && helmetBroken) {
        p.socket.emit('error_msg', { message: '你的防彈衣與頭盔皆已損壞消失！' });
      } else if (armorBroken) {
        p.socket.emit('error_msg', { message: '你的防彈衣已損壞消失！' });
      } else if (helmetBroken) {
        p.socket.emit('error_msg', { message: '你的防彈頭盔已損壞消失！' });
      }
    }

    // Trigger action interrupt upon damage
    if (p.searchingContainerId) {
      p.searchingContainerId = null;
      p.searchTimer = 0;
      p.socket.emit('action_cancelled', { reason: '受傷中斷開箱' });
    }
    if (p.usingMed) {
      p.usingMed = false;
      p.socket.emit('action_cancelled', { reason: '受傷中斷治療' });
    }

    p.socket.emit('damaged', { health: p.health, damage: finalDamage });

    if (p.health <= 0) {
      handlePlayerDeath(mapId, target.id, p, sourceId);
    }
  } else if (targetType === 'bot') {
    const b = target;
    let mult = 1.0;
    if (b.equipped) {
      if (b.equipped.armor) {
        const stats = getItemStats(b.equipped.armor);
        const red = stats ? (stats.reduction || 0) : 0;
        mult *= (1 - red);
      }
      if (b.equipped.helmet) {
        const stats = getItemStats(b.equipped.helmet);
        const red = stats ? (stats.reduction || 0) : 0;
        mult *= (1 - red);
      }
      finalDamage = Math.round(baseDamage * mult);

      // Degrade bot durability of armor and helmet
      if (b.equipped.armor) {
        const stats = getItemStats(b.equipped.armor);
        const dec = Math.max(1, Math.ceil(finalDamage * 0.15));
        if (b.equipped.armor.durability !== undefined) {
          b.equipped.armor.durability = Math.max(0, b.equipped.armor.durability - dec);
        } else if (stats && stats.maxDurability) {
          b.equipped.armor.durability = Math.max(0, stats.maxDurability - dec);
        }
        if (b.equipped.armor.durability <= 0) {
          b.equipped.armor = null;
        }
      }
      if (b.equipped.helmet) {
        const stats = getItemStats(b.equipped.helmet);
        const dec = Math.max(1, Math.ceil(finalDamage * 0.10));
        if (b.equipped.helmet.durability !== undefined) {
          b.equipped.helmet.durability = Math.max(0, b.equipped.helmet.durability - dec);
        } else if (stats && stats.maxDurability) {
          b.equipped.helmet.durability = Math.max(0, stats.maxDurability - dec);
        }
        if (b.equipped.helmet.durability <= 0) {
          b.equipped.helmet = null;
        }
      }
    } else {
      // Bots have standard flat reduction of 10% for simplicity
      finalDamage = Math.round(baseDamage * 0.9);
    }
    b.health -= finalDamage;
    
    // Switch bot state to chase the attacker if it's a player
    const attackerPlayer = raidPlayers.get(sourceId);
    if (attackerPlayer && b.health > 0) {
      b.state = 'chase';
      b.chaseTarget = sourceId;
    }

    if (b.health <= 0) {
      handleBotDeath(mapId, b, sourceId);
    }
  }
}

// ----------------------------------------------------
// Death & Extraction Processing
// ----------------------------------------------------
function handlePlayerDeath(mapId, socketId, p, killerId) {
  console.log(\`Player \${p.username} was killed in-raid.\`);
  const raid = raids[mapId];

  // Update quests progress for killer if killer is player
  if (killerId) {
    const killer = raidPlayers.get(killerId);
    if (killer && killer.quests) {
      let questsChanged = false;
      killer.quests = killer.quests.map(q => {
        if (q.id === 'kill_players' && q.progress < q.target) {
          q.progress++;
          questsChanged = true;
        }
        return q;
      });
      if (questsChanged) {
        db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
          JSON.stringify(killer.quests),
          killer.userId
        );
        killer.socket.emit('quests_updated', { quests: killer.quests });
      }
    }
  }
  
  // 1. Pack inventory items and spawn corpse loot box
  const corpseId = 'corpse-' + socketId + '-' + Date.now();
  const corpse = {
    id: corpseId,
    name: \`\${p.username} 的屍體\`,
    x: p.x,
    y: p.y,
    type: 'corpse',
    isCorpse: true,
    cols: 6,
    rows: 6,
    items: []
  };

  // Pack equipped gear + backpack items
  packItemsIntoCorpse(p.equipped, p.stash, corpse.items);
  raid.containers.set(corpseId, corpse);

  // Remove corpse after 30 seconds
  setTimeout(() => {
    raid.containers.delete(corpseId);
    raidPlayers.forEach(player => {
      if (player.mapId === mapId && player.searchingContainerId === corpseId) {
        player.searchingContainerId = null;
        player.socket.emit('container_closed');
      }
    });
  }, 30000);

  // 2. Wipe player equipped gear and save to db (Lost all gear!)
  const isTrash = (item) => item && ITEMS[item.type] && ITEMS[item.type].type === 'trash';
  const updatedEquipped = {
    helmet: isTrash(p.equipped.helmet) ? p.equipped.helmet : null,
    armor: isTrash(p.equipped.armor) ? p.equipped.armor : null,
    weapon: isTrash(p.equipped.weapon) ? p.equipped.weapon : null,
    pocket1: isTrash(p.equipped.pocket1) ? p.equipped.pocket1 : null,
    pocket2: isTrash(p.equipped.pocket2) ? p.equipped.pocket2 : null,
    ammo: isTrash(p.equipped.ammo) ? p.equipped.ammo : null,
    quick1: isTrash(p.equipped.quick1) ? p.equipped.quick1 : null,
    quick2: isTrash(p.equipped.quick2) ? p.equipped.quick2 : null,
    quick3: isTrash(p.equipped.quick3) ? p.equipped.quick3 : null,
    quick4: isTrash(p.equipped.quick4) ? p.equipped.quick4 : null,
    quick5: isTrash(p.equipped.quick5) ? p.equipped.quick5 : null,
    backpack: null
  };

  if (p.equipped.backpack) {
    const hasTrash = p.equipped.backpack.items && p.equipped.backpack.items.some(it => isTrash(it));
    if (hasTrash) {
      updatedEquipped.backpack = {
        ...p.equipped.backpack,
        items: p.equipped.backpack.items.filter(it => isTrash(it))
      };
    }
  }

  try {
    updateUserStash.run(
      JSON.stringify(p.stash),
      JSON.stringify(updatedEquipped),
      p.cash, // Keep cash
      p.xp,   // Keep xp
      p.level,
      1,      // deployed_after_relief = 1
      p.userId
    );
  } catch (err) {
    console.error('Error updating player death DB:', err.message);
  }

  // 3. Emit died event and remove player from active match
  p.socket.emit('raid_died', { killerName: getKillerName(mapId, killerId) });
  p.socket.leave(mapId);
  raidPlayers.delete(socketId);
}

function handleBotDeath(mapId, bot, killerId) {
  console.log(\`Bot \${bot.name} was killed.\`);
  const raid = raids[mapId];

  // Update quests progress for killer if killer is player
  if (killerId) {
    const killer = raidPlayers.get(killerId);
    if (killer && killer.quests) {
      let questsChanged = false;
      killer.quests = killer.quests.map(q => {
        if (bot.isBoss) {
          if (q.id === 'kill_boss' && q.progress < q.target) {
            q.progress++;
            questsChanged = true;
          }
        } else {
          if (q.id === 'kill_bots' && q.progress < q.target) {
            q.progress++;
            questsChanged = true;
          }
        }
        return q;
      });
      if (questsChanged) {
        db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
          JSON.stringify(killer.quests),
          killer.userId
        );
        killer.socket.emit('quests_updated', { quests: killer.quests });
      }
    }
  }
  
  // Spawn corpse loot box
  const corpseId = 'corpse-bot-' + Date.now();
  const corpse = {
    id: corpseId,
    name: \`\${bot.name} 的屍體\`,
    x: bot.x,
    y: bot.y,
    type: 'corpse',
    isCorpse: true,
    cols: bot.isBoss ? 6 : 4,
    rows: bot.isBoss ? 6 : 4,
    items: []
  };

  // Fill bot corpse with random loot
  const lootItems = [];
  if (bot.isBoss) {
    if (bot.name === 'BOSS-洪偉能') {
      lootItems.push({ id: 'loot-' + Math.random(), type: 'machine_gun', rarity: 'red', x: 0, y: 0, count: 1, ammoCount: 150 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'armor_heavy', rarity: 'red', x: 4, y: 0, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'helmet', rarity: 'red', x: 0, y: 2, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'backpack_small', rarity: 'red', x: 2, y: 2, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 0, y: 4, count: 60 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 1, y: 4, count: 60 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_556', rarity: 'white', x: 2, y: 4, count: 60 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 3, y: 4, count: 3 });
    } else {
      lootItems.push({ id: 'loot-' + Math.random(), type: 'shotgun', rarity: 'gold', x: 0, y: 0, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'armor_heavy', rarity: 'red', x: 0, y: 1, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'helmet', rarity: 'red', x: 2, y: 1, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'backpack_small', rarity: 'red', x: 4, y: 1, count: 1 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_12g', rarity: 'white', x: 0, y: 3, count: 30 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'ammo_12g', rarity: 'white', x: 1, y: 3, count: 30 });
      lootItems.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 2, y: 3, count: 3 });
    }
  } else {
    const botRarity = getRandomRarity();
    const wInfo = ITEMS[bot.weaponType];
    const ammoType = wInfo ? (wInfo.ammoType || 'ammo_9mm') : 'ammo_9mm';

    lootItems.push({ id: 'loot-' + Math.random(), type: bot.weaponType, rarity: botRarity, x: 0, y: 0, count: 1 });
    lootItems.push({ id: 'loot-' + Math.random(), type: ammoType, rarity: 'white', x: 0, y: 1, count: 30 });
    if (Math.random() < 0.4) {
      lootItems.push({ id: 'loot-' + Math.random(), type: 'bandage', rarity: 'white', x: 2, y: 0, count: 2 });
    }
  }
  corpse.items = lootItems;
  raid.containers.set(corpseId, corpse);

  // Delete bot corpse after 30 seconds
  setTimeout(() => {
    raid.containers.delete(corpseId);
    raidPlayers.forEach(player => {
      if (player.mapId === mapId && player.searchingContainerId === corpseId) {
        player.searchingContainerId = null;
        player.socket.emit('container_closed');
      }
    });
  }, 30000);

  // Reward XP to killer
  const killer = raidPlayers.get(killerId);
  if (killer) {
    killer.xp += 150;
    const oldLvl = killer.level;
    killer.level = Math.floor(killer.xp / 1000) + 1;
    killer.socket.emit('xp_gained', { xp: 150, level: killer.level, levelUp: killer.level > oldLvl });
  }

  // Respawn bot scheduler
  if (bot.isBoss) {
    const idx = raid.bots.findIndex(b => b.id === bot.id);
    if (idx !== -1) {
      raid.bots.splice(idx, 1);
    }
    if (bot.name === 'BOSS-洪偉能') {
      raid.bossAlive = false;
      io.to('map2').emit('error_msg', { message: '🎉 BOSS-洪偉能 已被擊殺！中心撤離點已解鎖！' });
      // Respawn boss 3 mins later
      setTimeout(() => {
        spawnBoss2();
      }, 180000);
    } else {
      raid.bossAlive = false;
      raid.bossRespawnAllowed = false;
      setTimeout(() => {
        raid.bossRespawnAllowed = true;
      }, 90000);
    }
  } else {
    if (bot.botIndex !== undefined && bot.botIndex !== null) {
      setTimeout(() => {
        raid.bots[bot.botIndex] = spawnBot(bot.botIndex, mapId);
      }, 15000);
    }
  }
}

function handleExtraction(mapId, socketId, p) {
  console.log(\`Player \${p.username} extracted successfully!\`);

  // Update quests progress for extract_success
  let questsChanged = false;
  if (p.quests) {
    p.quests = p.quests.map(q => {
      if (q.id === 'extract_success' && q.progress < q.target) {
        q.progress++;
        questsChanged = true;
      }
      return q;
    });
  }

  // 1. Player brought back everything equipped
  // Update DB with current equipped items and stash items
  try {
    updateUserStash.run(
      JSON.stringify(p.stash),
      JSON.stringify(p.equipped),
      p.cash,
      p.xp + 300, // Reward XP for extraction
      Math.floor((p.xp + 300) / 1000) + 1,
      1,          // deployed_after_relief = 1
      p.userId
    );
    if (questsChanged) {
      db.prepare('UPDATE users SET quests_json = ? WHERE id = ?').run(
        JSON.stringify(p.quests),
        p.userId
      );
    }
  } catch (err) {
    console.error('Error saving extraction state:', err.message);
  }

  p.socket.emit('raid_extracted', { xpGained: 300 });
  p.socket.leave(mapId);
  raidPlayers.delete(socketId);
}

function getKillerName(mapId, id) {
  const p = raidPlayers.get(id);
  if (p) return p.username;
  const raid = raids[mapId];
  if (raid) {
    const bot = raid.bots.find(b => b.id === id);
    if (bot) return bot.name;
  }
  return '未知威脅';
}`;

// 5. Replace enter_raid listener (lines 1895 to 1999)
const enterRaidSearch = `  // Enter Raid
  socket.on('enter_raid', ({ userId }) => {
    try {
      const user = selectUserById.get(userId);
      if (!user) return socket.emit('error_msg', { message: '無法讀取帳號存檔' });

      // Check if player is already in raid (prevent duplicate session)
      let duplicate = false;
      raidPlayers.forEach((p, socketId) => {
        if (p.userId === userId) duplicate = socketId;
      });

      if (duplicate) {
        // Drop existing player
        const oldP = raidPlayers.get(duplicate);
        if (oldP) {
          oldP.socket.emit('error_msg', { message: '在其他地方登入' });
          raidPlayers.delete(duplicate);
        }
      }

      const updatedUser = checkAndResetDailyQuests(user);

      // Read gear stats
      const equipped = sanitizeEquipped(JSON.parse(updatedUser.equipped_json));
      const stash = JSON.parse(updatedUser.stash_json);

      let maxAmmo = 0;
      let ammoCount = 0;
      let weaponType = null;
      if (equipped.weapon) {
        weaponType = equipped.weapon.type;
        const wInfo = ITEMS[weaponType];
        if (wInfo) {
          maxAmmo = wInfo.maxAmmo;
          // Sub-ammo validation: count from gun properties if stored, or start full
          ammoCount = equipped.weapon.ammoCount !== undefined ? equipped.weapon.ammoCount : maxAmmo;
        }
      }

      // Calculate speed
      let speed = 9.0; // Base speed: 9px per tick (180px/s)
      if (equipped.armor && equipped.armor.type === 'armor_heavy') {
        speed = 7.65; // 15% speed reduction
      }

      // 等級速度加成：每提升一級增加 1%
      const levelSpeedBonus = 1 + (user.level || 1) * 0.01;
      speed *= levelSpeedBonus;

      // Spawn coordinate
      const spawn = playerSpawns[Math.floor(Math.random() * playerSpawns.length)];

      const playerState = {
        userId: user.id,
        username: user.username,
        x: spawn.x,
        y: spawn.y,
        vx: 0,
        vy: 0,
        angle: 0,
        health: 100,
        maxHealth: 100,
        weaponType: weaponType,
        maxAmmo: maxAmmo,
        ammoCount: ammoCount,
        reloading: false,
        reloadTimer: 0,
        usingMed: false,
        medTimer: 0,
        medType: null,
        searchingContainerId: null,
        searchTimer: 0,
        extracting: false,
        extractTimer: 10.0,
        equipped: equipped,
        stash: stash,
        cash: updatedUser.cash,
        xp: updatedUser.xp,
        level: updatedUser.level,
        speed: speed,
        quests: JSON.parse(updatedUser.quests_json),
        medal_count: updatedUser.medal_count || 0,
        socket: socket
      };

      // Reset the relief deployment flag on successful entry
      db.prepare('UPDATE users SET deployed_after_relief = 1 WHERE id = ?').run(userId);

      raidPlayers.set(socket.id, playerState);
      socket.emit('joined_raid', {
        x: playerState.x,
        y: playerState.y,
        health: playerState.health,
        maxHealth: playerState.maxHealth,
        ammoCount: playerState.ammoCount,
        maxAmmo: playerState.maxAmmo,
        weaponType: playerState.weaponType,
        mapGrid: mapGrid,
        extractions: extractions
      });
      console.log(\`Player \${user.username} entered raid successfully.\`);
    } catch (err) {
      socket.emit('error_msg', { message: '進入戰局失敗：' + err.message });
    }
  });`;

const enterRaidReplacement = `  // Enter Raid
  socket.on('enter_raid', ({ userId, mapId }) => {
    try {
      const selectedMapId = mapId === 'map2' ? 'map2' : 'map1';
      const raid = raids[selectedMapId];

      const user = selectUserById.get(userId);
      if (!user) return socket.emit('error_msg', { message: '無法讀取帳號存檔' });

      // Check if player is already in raid (prevent duplicate session)
      let duplicate = false;
      raidPlayers.forEach((p, socketId) => {
        if (p.userId === userId) duplicate = socketId;
      });

      if (duplicate) {
        // Drop existing player
        const oldP = raidPlayers.get(duplicate);
        if (oldP) {
          oldP.socket.emit('error_msg', { message: '在其他地方登入' });
          oldP.socket.leave(oldP.mapId);
          raidPlayers.delete(duplicate);
        }
      }

      const updatedUser = checkAndResetDailyQuests(user);

      // Read gear stats
      const equipped = sanitizeEquipped(JSON.parse(updatedUser.equipped_json));
      const stash = JSON.parse(updatedUser.stash_json);

      let maxAmmo = 0;
      let ammoCount = 0;
      let weaponType = null;
      if (equipped.weapon) {
        weaponType = equipped.weapon.type;
        const wInfo = ITEMS[weaponType];
        if (wInfo) {
          maxAmmo = wInfo.maxAmmo;
          // Sub-ammo validation: count from gun properties if stored, or start full
          ammoCount = equipped.weapon.ammoCount !== undefined ? equipped.weapon.ammoCount : maxAmmo;
        }
      }

      // Calculate speed
      let speed = 9.0; // Base speed: 9px per tick (180px/s)
      if (equipped.armor && equipped.armor.type === 'armor_heavy') {
        speed = 7.65; // 15% speed reduction
      }

      // 等級速度加成：每提升一級增加 1%
      const levelSpeedBonus = 1 + (user.level || 1) * 0.01;
      speed *= levelSpeedBonus;

      // Spawn coordinate
      const spawn = raid.playerSpawns[Math.floor(Math.random() * raid.playerSpawns.length)];

      const playerState = {
        userId: user.id,
        username: user.username,
        mapId: selectedMapId,
        x: spawn.x,
        y: spawn.y,
        vx: 0,
        vy: 0,
        angle: 0,
        health: 100,
        maxHealth: 100,
        weaponType: weaponType,
        maxAmmo: maxAmmo,
        ammoCount: ammoCount,
        reloading: false,
        reloadTimer: 0,
        usingMed: false,
        medTimer: 0,
        medType: null,
        searchingContainerId: null,
        searchTimer: 0,
        extracting: false,
        extractTimer: 10.0,
        equipped: equipped,
        stash: stash,
        cash: updatedUser.cash,
        xp: updatedUser.xp,
        level: updatedUser.level,
        speed: speed,
        quests: JSON.parse(updatedUser.quests_json),
        medal_count: updatedUser.medal_count || 0,
        socket: socket
      };

      // Reset the relief deployment flag on successful entry
      db.prepare('UPDATE users SET deployed_after_relief = 1 WHERE id = ?').run(userId);

      socket.join(selectedMapId);
      raidPlayers.set(socket.id, playerState);
      socket.emit('joined_raid', {
        mapId: selectedMapId,
        x: playerState.x,
        y: playerState.y,
        health: playerState.health,
        maxHealth: playerState.maxHealth,
        ammoCount: playerState.ammoCount,
        maxAmmo: playerState.maxAmmo,
        weaponType: playerState.weaponType,
        mapGrid: raid.grid,
        extractions: raid.extractions
      });
      console.log(\`Player \${user.username} entered raid successfully on \${selectedMapId}.\`);
    } catch (err) {
      socket.emit('error_msg', { message: '進入戰局失敗：' + err.message });
    }
  });`;

// 6. Action handlers update: executeShoot mapId, containers/staticContainers -> map specific raids[p.mapId].containers
const actionHandlersSearch1 = `      executeShoot(p.x, p.y, p.angle, firedWeaponType, socket.id, false);`;
const actionHandlersReplacement1 = `      executeShoot(p.mapId, p.x, p.y, p.angle, firedWeaponType, socket.id, false);`;

const actionHandlersSearch2 = `    if (slot === 'backpack') {
      // Backpack must be empty before unequipped in raid
      const innerItems = item.items || [];
      if (innerItems.length > 0) {
        return socket.emit('error_msg', { message: '必須先清空背包才能卸載' });
      }
      
      // Drop empty backpack to floor as a container box
      const boxId = 'box-drop-' + Date.now();
      const dropBox = {
        id: boxId,
        name: '掉落的背包',
        x: p.x,
        y: p.y,
        type: 'supply_box',
        cols: 4,
        rows: 4,
        items: []
      };
      containers.set(boxId, dropBox);
      p.equipped.backpack = { type: null, items: [] };
      socket.emit('unequip_success', { equipped: p.equipped });
      return;
    }`;

const actionHandlersReplacement2 = `    if (slot === 'backpack') {
      // Backpack must be empty before unequipped in raid
      const innerItems = item.items || [];
      if (innerItems.length > 0) {
        return socket.emit('error_msg', { message: '必須先清空背包才能卸載' });
      }
      
      const raid = raids[p.mapId];
      if (!raid) return;

      // Drop empty backpack to floor as a container box
      const boxId = 'box-drop-' + Date.now();
      const dropBox = {
        id: boxId,
        name: '掉落的背包',
        x: p.x,
        y: p.y,
        type: 'supply_box',
        cols: 4,
        rows: 4,
        items: []
      };
      raid.containers.set(boxId, dropBox);
      p.equipped.backpack = { type: null, items: [] };
      socket.emit('unequip_success', { equipped: p.equipped });
      return;
    }`;

const actionHandlersSearch3 = `  // Searching Loot Crate
  socket.on('start_search_container', ({ containerId }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0 || p.reloading || p.usingMed) return;

    const c = containers.get(containerId);`;

const actionHandlersReplacement3 = `  // Searching Loot Crate
  socket.on('start_search_container', ({ containerId }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0 || p.reloading || p.usingMed) return;

    const raid = raids[p.mapId];
    if (!raid) return;

    const c = raid.containers.get(containerId);`;

const actionHandlersSearch4 = `  // Fast Loot or Drag Loot from Crate to Backpack
  socket.on('loot_item', ({ containerId, itemId, toX, toY }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0) return;

    const c = containers.get(containerId);`;

const actionHandlersReplacement4 = `  // Fast Loot or Drag Loot from Crate to Backpack
  socket.on('loot_item', ({ containerId, itemId, toX, toY }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0) return;

    const raid = raids[p.mapId];
    if (!raid) return;

    const c = raid.containers.get(containerId);`;

const actionHandlersSearch5 = `    // Refresh inventory and container for client
    socket.emit('unequip_success', { equipped: p.equipped });
    
    if (c.items.length === 0) {
      containers.delete(c.id);
      socket.emit('container_closed');`;

const actionHandlersReplacement5 = `    // Refresh inventory and container for client
    socket.emit('unequip_success', { equipped: p.equipped });
    
    if (c.items.length === 0) {
      raid.containers.delete(c.id);
      socket.emit('container_closed');`;

const actionHandlersSearch6 = `  // Transfer item from Backpack to Container inside raid
  socket.on('put_item_to_container', ({ containerId, itemId, toX, toY }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0) return;

    const c = containers.get(containerId);`;

const actionHandlersReplacement6 = `  // Transfer item from Backpack to Container inside raid
  socket.on('put_item_to_container', ({ containerId, itemId, toX, toY }) => {
    const p = raidPlayers.get(socket.id);
    if (!p || p.health <= 0) return;

    const raid = raids[p.mapId];
    if (!raid) return;

    const c = raid.containers.get(containerId);`;

const actionHandlersSearch7 = `    // Create container
    const dropId = 'dropped-' + Date.now() + '-' + Math.round(Math.random() * 10000);
    const dropBox = {
      id: dropId,
      name: '掉落的物資',
      x: p.x + (Math.random() - 0.5) * 20,
      y: p.y + (Math.random() - 0.5) * 20,
      type: 'supply_box',
      isCorpse: false,
      cols: 4,
      rows: 4,
      items: [{
        id: item.id || 'loot-' + Math.random(),
        type: type,
        x: 0,
        y: 0,
        count: count || 1,
        ammoCount: ammoCount
      }]
    };

    containers.set(dropId, dropBox);`;

const actionHandlersReplacement7 = `    const raid = raids[p.mapId];
    if (!raid) return;

    // Create container
    const dropId = 'dropped-' + Date.now() + '-' + Math.round(Math.random() * 10000);
    const dropBox = {
      id: dropId,
      name: '掉落的物資',
      x: p.x + (Math.random() - 0.5) * 20,
      y: p.y + (Math.random() - 0.5) * 20,
      type: 'supply_box',
      isCorpse: false,
      cols: 4,
      rows: 4,
      items: [{
        id: item.id || 'loot-' + Math.random(),
        type: type,
        x: 0,
        y: 0,
        count: count || 1,
        ammoCount: ammoCount
      }]
    };

    raid.containers.set(dropId, dropBox);`;

const actionHandlersSearch8 = `  // Disconnection handler (Treat as Raid death)
  socket.on('disconnect', () => {
    console.log(\`Socket disconnected: \${socket.id}\`);
    const p = raidPlayers.get(socket.id);
    if (p) {
      // Disconnection Penalty: Kill the player and spawn their corpse crate
      handlePlayerDeath(socket.id, p, null);
    }
  });`;

const actionHandlersReplacement8 = `  // Disconnection handler (Treat as Raid death)
  socket.on('disconnect', () => {
    console.log(\`Socket disconnected: \${socket.id}\`);
    const p = raidPlayers.get(socket.id);
    if (p) {
      // Disconnection Penalty: Kill the player and spawn their corpse crate
      handlePlayerDeath(p.mapId, socket.id, p, null);
    }
  });`;

// Apply replacements
function replaceBetweenAnchors(startAnchor, endAnchor, replacement) {
  const startIndex = content.indexOf(startAnchor);
  if (startIndex === -1) {
    console.error("Could not find start anchor: ", startAnchor);
    process.exit(1);
  }
  const endIndex = content.indexOf(endAnchor, startIndex + startAnchor.length);
  if (endIndex === -1) {
    console.error("Could not find end anchor: ", endAnchor);
    process.exit(1);
  }
  content = content.substring(0, startIndex) + replacement + content.substring(endIndex + endAnchor.length);
}

function replaceExact(findText, replaceText) {
  const index = content.indexOf(findText);
  if (index === -1) {
    console.error("Could not find exact matching content for: ", findText);
    process.exit(1);
  }
  content = content.replace(findText, replaceText);
}

replaceBetweenAnchors(
  'const MAP_SIZE = 32;',
  'spawnBoss();\n    }\n  }\n}, 30000);',
  mapSetupReplacement
);

replaceBetweenAnchors(
  'function checkTileCollision(x, y, r) {',
  'return { hit: false, x: x2, y: y2 };\n}',
  collisionReplacement
);

replaceBetweenAnchors(
  'function tick() {',
  '// Trigger loop\nsetInterval(tick, 50);',
  tickReplacement
);

replaceBetweenAnchors(
  'function executeShoot(shooterX, shooterY, angle, weaponType, sourceId, isBot = false) {',
  'function getKillerName(id) {\n  const p = raidPlayers.get(id);\n  if (p) return p.username;\n  const bot = bots.find(b => b.id === id);\n  if (bot) return bot.name;\n  return \'未知威脅\';\n}',
  combatReplacement
);

replaceBetweenAnchors(
  '  // Enter Raid\n  socket.on(\'enter_raid\', ({ userId }) => {',
  '      console.log(`Player ${user.username} entered raid successfully.`);\n    } catch (err) {\n      socket.emit(\'error_msg\', { message: \'進入戰局失敗：\' + err.message });\n    }\n  });',
  enterRaidReplacement
);

replaceExact(actionHandlersSearch1, actionHandlersReplacement1);
replaceExact(actionHandlersSearch2, actionHandlersReplacement2);
replaceExact(actionHandlersSearch3, actionHandlersReplacement3);
replaceExact(actionHandlersSearch4, actionHandlersReplacement4);
replaceExact(actionHandlersSearch5, actionHandlersReplacement5);
replaceExact(actionHandlersSearch6, actionHandlersReplacement6);
replaceExact(actionHandlersSearch7, actionHandlersReplacement7);
replaceExact(actionHandlersSearch8, actionHandlersReplacement8);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Successfully updated server.js!');
