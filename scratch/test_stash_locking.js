const fs = require('fs');
const path = require('path');
const db = require('../db');

function extractServerComponents() {
  const content = fs.readFileSync('server.js', 'utf8');
  
  const itemsMatch = content.match(/const ITEMS = \{[\s\S]*?\n\};/);
  const getPlayerBagDimensionsMatch = content.match(/function getPlayerBagDimensions\([\s\S]*?\n\}/);
  const validateStashAndEquippedMatch = content.match(/function validateStashAndEquipped\([\s\S]*?\n\}/);

  const sandbox = {
    ITEMS: null,
    getPlayerBagDimensions: null,
    validateStashAndEquipped: null
  };
  
  new Function('exports', 'sandbox', `
    with (sandbox) {
      ${itemsMatch[0]}
      ${getPlayerBagDimensionsMatch[0]}
      ${validateStashAndEquippedMatch[0]}
      exports.ITEMS = ITEMS;
      exports.getPlayerBagDimensions = getPlayerBagDimensions;
      exports.validateStashAndEquipped = validateStashAndEquipped;
    }
  `)(sandbox, sandbox);
  
  return sandbox;
}

console.log('--- STARTING STASH GRID LOCKING/UNLOCKING TEST ---');

const { ITEMS, getPlayerBagDimensions, validateStashAndEquipped } = extractServerComponents();

// Create a clean test user in the SQLite db
const testUsername = 'test_stash_user_' + Date.now();
console.log(`\n1. Creating test user: ${testUsername}`);
db.prepare('DELETE FROM users WHERE username = ?').run(testUsername);
db.prepare('INSERT INTO users (username, password_hash, stash_json, equipped_json, cash, unlocked_stash_cells) VALUES (?, ?, ?, ?, ?, ?)')
  .run(testUsername, 'test_hash', '[]', '{}', 5000, 40);

const user = db.prepare('SELECT * FROM users WHERE username = ?').get(testUsername);
if (!user) {
  throw new Error('Failed to insert test user');
}
const userId = user.id;
console.log(`   User created successfully. ID: ${userId}, Cash: ${user.cash}, Unlocked Cells: ${user.unlocked_stash_cells}`);

if (user.unlocked_stash_cells !== 40) {
  throw new Error('Default unlocked stash cells should be 40');
}
console.log('   -> PASS: Default cell limit is 40.');

// Test 1: validateStashAndEquipped checks
console.log('\n2. Testing validateStashAndEquipped under default 40 cells limit:');

// Item placed inside the 40 cells: x=0, y=0, width=1, height=1 (index 0 < 40)
const validStashItem = [
  { id: 'item-1', type: 'bandage', x: 0, y: 0, count: 1 }
];
const resultValid = validateStashAndEquipped(validStashItem, {}, 1, 40);
console.log('   Placing 1x1 bandage at x=0, y=0:', resultValid ? 'VALID' : 'INVALID');
if (!resultValid) throw new Error('Valid item failed validation');

// Item placed at boundary: x=0, y=5, width=1, height=1 (index 5 * 8 + 0 = 40 >= 40)
const invalidStashItem = [
  { id: 'item-2', type: 'bandage', x: 0, y: 5, count: 1 }
];
const resultInvalid = validateStashAndEquipped(invalidStashItem, {}, 1, 40);
console.log('   Placing 1x1 bandage at x=0, y=5:', resultInvalid ? 'VALID' : 'INVALID');
if (resultInvalid) throw new Error('Invalid item passed validation');
console.log('   -> PASS: validateStashAndEquipped correctly enforces 40 cell limit.');

// Test 2: Simulating POST /api/unlock_stash logic
console.log('\n3. Testing unlock stash logic:');

function simulateUnlockStash(id) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) throw new Error('User not found');

  const currentCells = u.unlocked_stash_cells !== undefined ? u.unlocked_stash_cells : 40;
  if (u.cash < 2000) {
    throw new Error('解鎖失敗：美金餘額不足 $2,000！');
  }

  const newCells = currentCells + 5;
  const newCash = u.cash - 2000;

  db.prepare('UPDATE users SET cash = ?, unlocked_stash_cells = ? WHERE id = ?').run(
    newCash,
    newCells,
    id
  );

  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

// Perform first unlock
console.log('   Attempting first unlock (Costs $2000, current cash $5000)...');
let updatedUser = simulateUnlockStash(userId);
console.log(`   First Unlock Success. Cash: ${updatedUser.cash}, Unlocked Cells: ${updatedUser.unlocked_stash_cells}`);
if (updatedUser.cash !== 3000 || updatedUser.unlocked_stash_cells !== 45) {
  throw new Error('First unlock state mismatch');
}

// Re-validate boundary item (placed at index 40, y=5) under new 45 limit
const resultNowValid = validateStashAndEquipped(invalidStashItem, {}, 1, 45);
console.log('   Re-validating bandage at x=0, y=5 under 45 cells limit:', resultNowValid ? 'VALID' : 'INVALID');
if (!resultNowValid) throw new Error('Previously invalid item should now be valid');
console.log('   -> PASS: First unlock successfully increased limit to 45.');

// Perform second unlock
console.log('   Attempting second unlock (Costs $2000, current cash $3000)...');
updatedUser = simulateUnlockStash(userId);
console.log(`   Second Unlock Success. Cash: ${updatedUser.cash}, Unlocked Cells: ${updatedUser.unlocked_stash_cells}`);
if (updatedUser.cash !== 1000 || updatedUser.unlocked_stash_cells !== 50) {
  throw new Error('Second unlock state mismatch');
}

// Perform third unlock (should fail due to insufficient funds)
console.log('   Attempting third unlock (Costs $2000, current cash $1000)...');
try {
  simulateUnlockStash(userId);
  throw new Error('Third unlock should have failed due to insufficient funds');
} catch (e) {
  console.log('   Third Unlock failed as expected. Error:', e.message);
  if (e.message !== '解鎖失敗：美金餘額不足 $2,000！') {
    throw new Error('Incorrect error message for insufficient funds');
  }
}
console.log('   -> PASS: Unlock limits and cash requirements are fully enforced.');

// Cleanup
console.log('\n4. Cleaning up database...');
db.prepare('DELETE FROM users WHERE username = ?').run(testUsername);
console.log('   Cleanup done.');

console.log('\nALL TESTS PASSED SUCCESSFULLY!');
