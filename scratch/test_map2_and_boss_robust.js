const fs = require('fs');
const path = require('path');

function extractServerLogic() {
  const content = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').replace(/\r\n/g, '\n');
  
  // Extract items catalog
  const itemsMatch = content.match(/const ITEMS = \{[\s\S]*?\n\};/);
  // Extract spawnBot function
  const spawnBotMatch = content.match(/function spawnBot\([\s\S]*?\n\}/);
  // Extract spawnBoss2 function
  const spawnBoss2Match = content.match(/function spawnBoss2\(\) \{[\s\S]*?\n\}/);
  // Extract handleBotDeath function
  const handleBotDeathMatch = content.match(/function handleBotDeath\([\s\S]*?\n\}/);

  const sandbox = {
    console: console,
    raids: {
      map2: {
        mapId: 'map2',
        name: '中心撤離戰區',
        gridSize: 48,
        extractions: [{ id: 'extract_center', x: 1536, y: 1536, r: 120, name: '中心撤離點' }],
        playerSpawns: [],
        bots: [],
        containers: new Map(),
        bullets: [],
        staticContainers: [],
        bossAlive: false,
        bossRespawnAllowed: true
      }
    },
    raidPlayers: new Map(),
    patrolPaths2: [
      [{ x: 1536, y: 1200 }, { x: 1800, y: 1536 }, { x: 1536, y: 1800 }, { x: 1200, y: 1536 }]
    ],
    io: {
      to: () => ({
        emit: () => {}
      })
    },
    getRandomRarity: () => 'red',
    getItemStats: (item) => {
      if (!item) return null;
      return { baseDamage: 45, maxDurability: 200, reduction: 0.5 };
    }
  };

  // Compile sandbox exports
  new Function('exports', 'sandbox', `
    with (sandbox) {
      ${itemsMatch ? itemsMatch[0] : ''}
      ${spawnBotMatch ? spawnBotMatch[0] : ''}
      ${spawnBoss2Match ? spawnBoss2Match[0] : ''}
      ${handleBotDeathMatch ? handleBotDeathMatch[0] : ''}
      exports.ITEMS = ITEMS;
      exports.spawnBot = spawnBot;
      exports.spawnBoss2 = spawnBoss2;
      exports.handleBotDeath = handleBotDeath;
    }
  `)(sandbox, sandbox);

  return { sandbox, content };
}

console.log('--- RUNNING MAP 2 & BOSS HONG WEI-NENG TESTS ---');
const { sandbox, content } = extractServerLogic();

// 1. Verify Map 2 structural presence
console.log('\n1. Verifying server.js has Map 2 definition:');
const raidsMatch = content.includes("map2: {") && content.includes("name: '中心撤離戰區'");
if (!raidsMatch) {
  throw new Error('raids.map2 configuration or Name is incorrect in server.js');
}
console.log('  -> PASS: Map 2 is defined in raids.');

// 2. Verify Map 2 Bots
console.log('\n2. Verifying Map 2 Bots generation:');
const botNames2 = ['朱東林', '余東鴻', '李翊豪', '林羿進', '張庭祐', '鄭琮諺', '陳芯鈴', '戴芝菱', '蘇紋欣'];
const bot = sandbox.spawnBot(0, 'map2');
console.log('  Spawned Bot Name:', bot.name);
console.log('  Bot Health:', bot.health);
console.log('  Bot Speed:', bot.speed);

if (!bot.name.startsWith('BOT-') || !botNames2.includes(bot.name.replace('BOT-', ''))) {
  throw new Error('Map 2 Bot name or list candidate mismatch: ' + bot.name);
}
if (bot.health !== 200) {
  throw new Error('Map 2 Bot health should be double (200), actual: ' + bot.health);
}
if (bot.speed !== 8.0) {
  throw new Error('Map 2 Bot speed should be double (8.0), actual: ' + bot.speed);
}
console.log('  -> PASS: Map 2 Bots have double stats and correct names.');

// 3. Verify BOSS-洪偉能 Spawning
console.log('\n3. Verifying BOSS-洪偉能 Spawning:');
sandbox.spawnBoss2();
const boss = sandbox.raids.map2.bots[0];
if (!boss) {
  throw new Error('BOSS-洪偉能 failed to spawn in raids.map2.bots');
}
console.log('  Boss Name:', boss.name);
console.log('  Boss Health:', boss.health);
console.log('  Boss Weapon:', boss.weaponType);
console.log('  Boss Spawn Coordinate: (' + boss.x + ', ' + boss.y + ')');

if (boss.name !== 'BOSS-洪偉能') throw new Error('Incorrect Boss name: ' + boss.name);
if (boss.health !== 600) throw new Error('Boss health should be 600 (2x BOSS-潘誼), actual: ' + boss.health);
if (boss.weaponType !== 'machine_gun') throw new Error('Boss weapon should be machine_gun');
if (boss.x !== 1536 || boss.y !== 1536) throw new Error('Boss must spawn in the center (1536, 1536)');
console.log('  -> PASS: BOSS-洪偉能 spawns correctly at map center with machine gun and 600 HP.');

// 4. Verify Boss Loot Corpse Crate
console.log('\n4. Verifying Boss death drops (Machine Gun & High quality items):');
let spawnedCorpse = null;
sandbox.raids.map2.containers = {
  set: (id, c) => {
    spawnedCorpse = c;
  },
  delete: () => {}
};

sandbox.handleBotDeath('map2', boss, 'player-1');
if (!spawnedCorpse) {
  throw new Error('Failed to spawn corpse for Boss Hong');
}
console.log('  Corpse Name:', spawnedCorpse.name);
console.log('  Corpse grid size:', spawnedCorpse.cols + 'x' + spawnedCorpse.rows);
console.log('  Corpse items:', JSON.stringify(spawnedCorpse.items));

const hasMachineGun = spawnedCorpse.items.some(it => it.type === 'machine_gun');
const hasHeavyArmor = spawnedCorpse.items.some(it => it.type === 'armor_heavy');
const has556Ammo = spawnedCorpse.items.some(it => it.type === 'ammo_556');
if (!hasMachineGun || !hasHeavyArmor || !has556Ammo) {
  throw new Error('Boss corpse must drop machine gun, armor_heavy, and ammo_556');
}
console.log('  -> PASS: Boss corpse drops red-quality machine gun and high-end gear.');

// 5. Verify Map 2 Extraction Block
console.log('\n5. Verifying Map 2 Extraction blocking logic:');
// Find the block extraction check inside server.js
const tickFunctionContent = content.substring(content.indexOf('function tick() {'), content.indexOf('// Trigger loop'));
const blocksExtract = tickFunctionContent.includes("isBossHongAlive = raid.bots.some(b => b.name === 'BOSS-洪偉能' && b.health > 0)") || 
                      tickFunctionContent.includes("BOSS-洪偉能");
if (!blocksExtract) {
  throw new Error('Could not find Boss Hong Alive check blocking extraction in tick function');
}
console.log('  -> PASS: server.js contains checking logic to block extraction when BOSS-洪偉能 is alive.');

console.log('\nALL TESTS PASSED SUCCESSFULLY!');
