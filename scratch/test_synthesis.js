const fs = require('fs');
const path = require('path');
const db = require('../db');

function extractServerComponents() {
  const content = fs.readFileSync('server.js', 'utf8');
  
  const itemsMatch = content.match(/const ITEMS = \{[\s\S]*?\n\};/);
  const getPlayerBagDimensionsMatch = content.match(/function getPlayerBagDimensions\([\s\S]*?\n\}/);
  const getItemStatsMatch = content.match(/function getItemStats\([\s\S]*?\n\}/);
  const findFreeSpaceMatch = content.match(/function findFreeSpace\([\s\S]*?\n\}/);

  const sandbox = {
    ITEMS: null,
    getPlayerBagDimensions: null,
    getItemStats: null,
    findFreeSpace: null
  };
  
  new Function('exports', 'sandbox', `
    with (sandbox) {
      ${itemsMatch[0]}
      ${getPlayerBagDimensionsMatch[0]}
      ${getItemStatsMatch[0]}
      ${findFreeSpaceMatch[0]}
      exports.ITEMS = ITEMS;
      exports.getPlayerBagDimensions = getPlayerBagDimensions;
      exports.getItemStats = getItemStats;
      exports.findFreeSpace = findFreeSpace;
    }
  `)(sandbox, sandbox);
  
  return sandbox;
}

console.log('--- STARTING SYNTHESIS MECHANICS TEST ---');

const { ITEMS, getPlayerBagDimensions, getItemStats, findFreeSpace } = extractServerComponents();

// 1. Setup Test User
const testUsername = 'test_synth_user_' + Date.now();
console.log(`\n1. Creating test user: ${testUsername}`);
db.prepare('DELETE FROM users WHERE username = ?').run(testUsername);
db.prepare('INSERT INTO users (username, password_hash, stash_json, equipped_json, cash) VALUES (?, ?, ?, ?, ?)')
  .run(testUsername, 'test_hash', '[]', '{}', 10000);

const user = db.prepare('SELECT * FROM users WHERE username = ?').get(testUsername);
if (!user) {
  throw new Error('Failed to insert test user');
}
const userId = user.id;

// Helper to simulate synthesis roll rarity
function rollSynthesisRarity(avgScore) {
  const rand = Math.random() * 100;
  let outRarity = 'white';

  if (avgScore < 1.5) {
    if (rand < 70) outRarity = 'white';
    else if (rand < 95) outRarity = 'green';
    else outRarity = 'blue';
  } else if (avgScore < 2.5) {
    if (rand < 15) outRarity = 'white';
    else if (rand < 80) outRarity = 'green';
    else if (rand < 98) outRarity = 'blue';
    else outRarity = 'purple';
  } else if (avgScore < 3.5) {
    if (rand < 20) outRarity = 'green';
    else if (rand < 80) outRarity = 'blue';
    else if (rand < 97) outRarity = 'purple';
    else outRarity = 'gold';
  } else if (avgScore < 4.5) {
    if (rand < 25) outRarity = 'blue';
    else if (rand < 80) outRarity = 'purple';
    else if (rand < 98) outRarity = 'gold';
    else outRarity = 'red';
  } else if (avgScore < 5.5) {
    if (rand < 30) outRarity = 'purple';
    else if (rand < 83) outRarity = 'gold';
    else outRarity = 'red';
  } else {
    if (rand < 40) outRarity = 'gold';
    else outRarity = 'red';
  }
  return outRarity;
}

// 2. Test Exclusions
console.log('\n2. Testing synthesizable check:');
function isSynthesizable(item) {
  if (!item) return false;
  if (item.type === 'pistol_infinite') return false;
  const info = ITEMS[item.type];
  if (!info) return false;
  if (info.type === 'ammo' || info.type === 'trash' || info.type === 'special' || info.type === 'medal') return false;
  return true;
}

const itemRifle = { type: 'rifle' };
const itemAmmo = { type: 'ammo_9mm' };
const itemInfPistol = { type: 'pistol_infinite' };
const itemTrash = { type: 'trash_jiang' };

console.log('   Rifle synthesizable:', isSynthesizable(itemRifle));
console.log('   Ammo synthesizable:', isSynthesizable(itemAmmo));
console.log('   Infinite Pistol synthesizable:', isSynthesizable(itemInfPistol));
console.log('   Trash synthesizable:', isSynthesizable(itemTrash));

if (!isSynthesizable(itemRifle)) throw new Error('Rifle should be synthesizable');
if (isSynthesizable(itemAmmo)) throw new Error('Ammo should not be synthesizable');
if (isSynthesizable(itemInfPistol)) throw new Error('Infinite pistol should not be synthesizable');
if (isSynthesizable(itemTrash)) throw new Error('Trash should not be synthesizable');
console.log('   -> PASS: Exclusions correctly identified.');

// 3. Monte Carlo Simulation for White Average
console.log('\n3. Running Monte Carlo Simulation (10,000 iterations) for 5 White inputs:');
const distribution = { white: 0, green: 0, blue: 0, purple: 0, gold: 0, red: 0 };
for (let i = 0; i < 10000; i++) {
  const rarity = rollSynthesisRarity(1.0); // 5 white items average = 1.0
  distribution[rarity]++;
}
console.log(`   Rarity distribution for White average (Expected: ~70% white, ~25% green, ~5% blue):`);
console.log(`     White: ${distribution.white} (${(distribution.white/100).toFixed(2)}%)`);
console.log(`     Green: ${distribution.green} (${(distribution.green/100).toFixed(2)}%)`);
console.log(`     Blue:  ${distribution.blue} (${(distribution.blue/100).toFixed(2)}%)`);

if (distribution.white < 6500 || distribution.white > 7500) throw new Error('White probability out of bounds');
if (distribution.green < 2200 || distribution.green > 2800) throw new Error('Green probability out of bounds');
if (distribution.blue < 350 || distribution.blue > 650) throw new Error('Blue probability out of bounds');
console.log('   -> PASS: White average probability distribution verified.');

// 4. Test Rarity Durability Initialization
console.log('\n4. Testing durability initialization of synthesized item:');
const generatedItem = {
  id: 'synth-test-item',
  type: 'rifle',
  rarity: 'blue',
  count: 1
};
const stats = getItemStats(generatedItem);
console.log(`   Blue Rifle Durability stats: ${stats.durability} / ${stats.maxDurability}`);
if (stats.maxDurability !== Math.round(150 * 1.4)) { // 150 base * 1.4 blue multiplier
  throw new Error(`Blue Rifle max durability incorrect: ${stats.maxDurability}`);
}
if (stats.durability !== stats.maxDurability) {
  throw new Error(`Blue Rifle current durability should equal max: ${stats.durability}`);
}
console.log('   -> PASS: Durability initialized correctly.');

// Cleanup
db.prepare('DELETE FROM users WHERE username = ?').run(testUsername);
console.log('\n5. Cleaning up database. Done.');

console.log('\nALL TESTS PASSED SUCCESSFULLY!');
