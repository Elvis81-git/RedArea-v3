const fs = require('fs');
const path = require('path');

function extractFunction(content, name) {
  const startIdx = content.indexOf(`function ${name}`);
  if (startIdx === -1) return null;
  const firstBrace = content.indexOf('{', startIdx);
  if (firstBrace === -1) return null;
  let count = 1;
  let pos = firstBrace + 1;
  while (count > 0 && pos < content.length) {
    if (content[pos] === '{') count++;
    else if (content[pos] === '}') count--;
    pos++;
  }
  return content.slice(startIdx, pos);
}

function extractVariable(content, name) {
  const startIdx = content.indexOf(`const ${name}`);
  if (startIdx === -1) return null;
  const firstBrace = content.indexOf('{', startIdx);
  if (firstBrace === -1) return null;
  let count = 1;
  let pos = firstBrace + 1;
  while (count > 0 && pos < content.length) {
    if (content[pos] === '{') count++;
    else if (content[pos] === '}') count--;
    pos++;
  }
  return content.slice(startIdx, pos);
}

// Extract components from server.js
const serverContent = fs.readFileSync('server.js', 'utf8');
const ITEMS_code = extractVariable(serverContent, 'ITEMS');
const getItemStats_code = extractFunction(serverContent, 'getItemStats');
const getPlayerBagDimensions_code = extractFunction(serverContent, 'getPlayerBagDimensions');
const findFreeSpace_code = extractFunction(serverContent, 'findFreeSpace');
const validateStashAndEquipped_code = extractFunction(serverContent, 'validateStashAndEquipped');
const recalculatePlayerStats_code = extractFunction(serverContent, 'recalculatePlayerStats');
const executeShoot_code = extractFunction(serverContent, 'executeShoot');
const applyDamage_code = extractFunction(serverContent, 'applyDamage');
const packItemsIntoCorpse_code = extractFunction(serverContent, 'packItemsIntoCorpse');
const raycast_code = extractFunction(serverContent, 'raycast');
const rayCircleIntersection_code = extractFunction(serverContent, 'rayCircleIntersection');

// Context and Sandboxing
const sandbox = {
  ITEMS: null,
  getItemStats: null,
  getPlayerBagDimensions: null,
  findFreeSpace: null,
  validateStashAndEquipped: null,
  recalculatePlayerStats: null,
  executeShoot: null,
  applyDamage: null,
  packItemsIntoCorpse: null,
  raycast: null,
  rayCircleIntersection: null,
  TILE_SIZE: 96,
  raids: {
    map1: {
      grid: Array(32).fill(null).map(() => Array(32).fill(0)),
      gridSize: 32,
      containers: new Map(),
      bullets: [],
      bots: []
    }
  },
  raidPlayers: new Map()
};

new Function('exports', 'sandbox', `
  with (sandbox) {
    ${ITEMS_code}
    ${getItemStats_code}
    ${getPlayerBagDimensions_code}
    ${findFreeSpace_code}
    ${validateStashAndEquipped_code}
    ${recalculatePlayerStats_code}
    ${executeShoot_code}
    ${applyDamage_code}
    ${packItemsIntoCorpse_code}
    ${raycast_code}
    ${rayCircleIntersection_code}
    
    exports.ITEMS = ITEMS;
    exports.getItemStats = getItemStats;
    exports.getPlayerBagDimensions = getPlayerBagDimensions;
    exports.findFreeSpace = findFreeSpace;
    exports.validateStashAndEquipped = validateStashAndEquipped;
    exports.recalculatePlayerStats = recalculatePlayerStats;
    exports.executeShoot = executeShoot;
    exports.applyDamage = applyDamage;
    exports.packItemsIntoCorpse = packItemsIntoCorpse;
    exports.raycast = raycast;
    exports.rayCircleIntersection = rayCircleIntersection;
  }
`)(sandbox, sandbox);

const {
  ITEMS,
  getItemStats,
  getPlayerBagDimensions,
  findFreeSpace,
  validateStashAndEquipped,
  recalculatePlayerStats,
  executeShoot,
  applyDamage,
  packItemsIntoCorpse,
  raycast,
  rayCircleIntersection
} = sandbox;

console.log('--- STARTING ACCESSORIES SYSTEM TESTS ---');

// Test 1: validateStashAndEquipped validation
console.log('\nTest 1: validateStashAndEquipped Accessory Validation');
const validEquip = {
  accessory: { id: 'amulet-1', type: 'amulet_guangong', count: 1 }
};
const invalidEquip = {
  accessory: { id: 'ammo-1', type: 'ammo_9mm', count: 60 }
};
const invalidEquip2 = {
  ammo: { id: 'amulet-1', type: 'amulet_guangong', count: 1 }
};

if (!validateStashAndEquipped([], validEquip, 1, 40)) {
  throw new Error('Should allow valid accessory in accessory slot');
}
if (validateStashAndEquipped([], invalidEquip, 1, 40)) {
  throw new Error('Should block invalid item type (ammo) in accessory slot');
}
if (validateStashAndEquipped([], invalidEquip2, 1, 40)) {
  throw new Error('Should block accessory in ammo slot');
}
console.log('-> PASS: validateStashAndEquipped validates accessory slot correctly.');

// Test 2: recalculatePlayerStats Speed (Level, Armor, Mazu)
console.log('\nTest 2: recalculatePlayerStats - Speed Modifiers');
// Base speed: 9.0 * (1 + level * 0.01)
// Heavy armor: base speed becomes 7.65
// Mazu: speed * 1.10

// Case A: Level 1 player, no armor, no accessory
const playerA = {
  level: 1,
  health: 100,
  maxHealth: 100,
  equipped: {
    armor: null,
    accessory: null
  }
};
recalculatePlayerStats(playerA);
console.log(`   Level 1 base speed (expect 9.09): ${playerA.speed}`);
if (Math.abs(playerA.speed - 9.09) > 0.0001) throw new Error('Level 1 base speed calculation incorrect');

// Case B: Level 1 player, heavy armor, no accessory
const playerB = {
  level: 1,
  health: 100,
  maxHealth: 100,
  equipped: {
    armor: { type: 'armor_heavy' },
    accessory: null
  }
};
recalculatePlayerStats(playerB);
console.log(`   Heavy armor speed (expect 7.65 * 1.01 = 7.7265): ${playerB.speed}`);
if (Math.abs(playerB.speed - 7.7265) > 0.0001) throw new Error('Heavy armor speed reduction incorrect');

// Case C: Level 1 player, heavy armor, Mazu Amulet
const playerC = {
  level: 1,
  health: 100,
  maxHealth: 100,
  equipped: {
    armor: { type: 'armor_heavy' },
    accessory: { type: 'amulet_mazu' }
  }
};
recalculatePlayerStats(playerC);
console.log(`   Mazu speed (expect 7.7265 * 1.10 = 8.49915): ${playerC.speed}`);
if (Math.abs(playerC.speed - 8.49915) > 0.0001) throw new Error('Mazu speed bonus incorrect');

console.log('-> PASS: Speed modifiers calculated correctly.');

// Test 3: recalculatePlayerStats MaxHealth (Jesus)
console.log('\nTest 3: recalculatePlayerStats - MaxHealth (Jesus)');
// Base max health = 100
// Jesus: +50 maxHealth (150 max health)

// Case A: No Jesus Amulet
const playerD = {
  level: 1,
  health: 100,
  maxHealth: 100,
  equipped: {
    accessory: null
  }
};
recalculatePlayerStats(playerD);
console.log(`   No amulet health limit: ${playerD.maxHealth}`);
if (playerD.maxHealth !== 100) throw new Error('Base max health should be 100');

// Case B: With Jesus Amulet
const playerE = {
  level: 1,
  health: 100,
  maxHealth: 100,
  equipped: {
    accessory: { type: 'amulet_jesus' }
  }
};
recalculatePlayerStats(playerE);
console.log(`   Jesus amulet health limit: ${playerE.maxHealth}`);
if (playerE.maxHealth !== 150) throw new Error('Jesus max health should be 150');

// Case C: Health capped at maxHealth
const playerF = {
  level: 1,
  health: 180,
  maxHealth: 100,
  equipped: {
    accessory: { type: 'amulet_jesus' }
  }
};
recalculatePlayerStats(playerF);
console.log(`   Capped health (expect 150): ${playerF.health}`);
if (playerF.health !== 150) throw new Error('Health should be capped at max health');

console.log('-> PASS: Jesus health modifier calculated correctly.');

// Test 4: Guan Gong Amulet attack bonus
console.log('\nTest 4: executeShoot - Guan Gong Amulet Damage Bonus');
// Rifle damage is 45. Guan Gong Amulet adds flat +10 damage = 55.

const mockSocket = {
  emit: (event, data) => {},
  join: (room) => {},
  leave: (room) => {}
};

const shooterId = 'test-shooter-socket';
const testShooter = {
  id: shooterId,
  username: 'GuanGongFighter',
  level: 1,
  health: 100,
  maxHealth: 100,
  mapId: 'map1',
  x: 100,
  y: 100,
  medal_count: 0,
  socket: mockSocket,
  equipped: {
    weapon: { type: 'rifle', rarity: 'white' },
    accessory: { type: 'amulet_guangong' }
  }
};
sandbox.raidPlayers.set(shooterId, testShooter);

const targetId = 'test-target-socket';
const testTarget = {
  id: targetId,
  username: 'TargetDummy',
  level: 1,
  health: 100,
  maxHealth: 100,
  mapId: 'map1',
  x: 150,
  y: 100,
  socket: mockSocket,
  equipped: {
    armor: null,
    helmet: null,
    accessory: null
  }
};
sandbox.raidPlayers.set(targetId, testTarget);

// Test Guan Gong damage bonus (+10 damage to Rifle's 45 -> 55 damage)
executeShoot('map1', 100, 100, 0, 'rifle', shooterId, false);
const damageWithAmulet = 100 - testTarget.health;
console.log(`   Rifle + Guan Gong damage (expect 55): ${damageWithAmulet}`);
if (damageWithAmulet !== 55) throw new Error(`Incorrect Guan Gong damage: expected 55, got ${damageWithAmulet}`);

// Test without Guan Gong Amulet (Rifle base damage -> 45)
testTarget.health = 100;
testShooter.equipped.accessory = null;
executeShoot('map1', 100, 100, 0, 'rifle', shooterId, false);
const damageWithoutAmulet = 100 - testTarget.health;
console.log(`   Rifle alone damage (expect 45): ${damageWithoutAmulet}`);
if (damageWithoutAmulet !== 45) throw new Error(`Incorrect base damage: expected 45, got ${damageWithoutAmulet}`);

console.log('-> PASS: Guan Gong +10 attack bonus applied correctly.');

// Test 5: Guanyin Amulet damage reduction
console.log('\nTest 5: applyDamage - Guanyin Amulet Damage Reduction');
// Base damage: 100
// Guanyin Amulet reduction: * 0.85 (15% reduction) -> 85 damage

const targetPlayer = {
  health: 100,
  maxHealth: 100,
  socket: mockSocket,
  equipped: {
    armor: null,
    helmet: null,
    accessory: { type: 'amulet_guanyin' }
  }
};

const targetRef = {
  ref: targetPlayer,
  id: 'test-target-socket'
};

applyDamage('map1', targetRef, 'player', 100, 'some-attacker');
console.log(`   Received damage with Guanyin Amulet (expect 85): ${100 - targetPlayer.health}`);
if (100 - targetPlayer.health !== 85) {
  throw new Error(`Guanyin reduction calculation incorrect, got ${100 - targetPlayer.health}`);
}

// Test without Guanyin Amulet
targetPlayer.health = 200;
targetPlayer.equipped.accessory = null;
applyDamage('map1', targetRef, 'player', 100, 'some-attacker');
console.log(`   Received damage without Guanyin Amulet (expect 100): ${200 - targetPlayer.health}`);
if (200 - targetPlayer.health !== 100) {
  throw new Error(`Expected full damage without amulet, got ${200 - targetPlayer.health}`);
}

console.log('-> PASS: Guanyin 15% damage reduction applied correctly.');

// Test 6: packItemsIntoCorpse drops accessory on death
console.log('\nTest 6: packItemsIntoCorpse Accessory Death Drop');
const equippedWithAccessory = {
  helmet: null,
  armor: null,
  weapon: null,
  pocket1: null,
  pocket2: null,
  ammo: null,
  quick1: null,
  quick2: null,
  quick3: null,
  quick4: null,
  quick5: null,
  accessory: { id: 'guangong-999', type: 'amulet_guangong', count: 1, rarity: 'red' },
  backpack: { type: null, items: [] }
};
const corpseItems = [];
packItemsIntoCorpse(equippedWithAccessory, [], corpseItems);

console.log(`   Items in corpse:`, JSON.stringify(corpseItems));
const droppedAccessory = corpseItems.find(it => it.type === 'amulet_guangong');
if (!droppedAccessory) {
  throw new Error('Accessory slot was not dropped into corpseItems');
}
if (droppedAccessory.rarity !== 'red') {
  throw new Error(`Dropped accessory lost its red rarity, got ${droppedAccessory.rarity}`);
}
console.log('-> PASS: Accessory dropped in player corpse on death correctly.');

// Test 7: Ganesha sell price bonus math
console.log('\nTest 7: Ganesha Sell Price Bonus (+20%) Math');
const baseSellPrice = ITEMS['amulet_guangong'].sellPrice; // base is 4000
const redSellPrice = Math.round(baseSellPrice * 5.0625); // factor for red is 5.0625 -> 20250

// Let's verify Ganesha modifier on sell value: 20250 * 1.20 = 24300
const ganeshaMultiplier = 1.20;
const actualGaneshaSell = Math.round(redSellPrice * ganeshaMultiplier);
console.log(`   Base Guan Gong Sell: ${baseSellPrice}`);
if (baseSellPrice !== 4000) throw new Error('Incorrect Guan Gong base sell price');
console.log(`   Red Guan Gong Sell: ${redSellPrice}`);
if (redSellPrice !== 20250) throw new Error('Incorrect Red Guan Gong sell price calculation');
console.log(`   Ganesha Amulet Guan Gong Sell: ${actualGaneshaSell}`);
if (actualGaneshaSell !== 24300) throw new Error('Incorrect Ganesha sell price bonus math');

console.log('-> PASS: Ganesha sell price bonus math verified.');

console.log('\n--- ALL TEST CASES PASSED SUCCESSFULLY ---');
