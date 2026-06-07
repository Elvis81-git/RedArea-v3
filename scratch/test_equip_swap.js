const fs = require('fs');

console.log('--- STARTING EQUIPPED SWAP TESTS ---');

// Mock data structures
const ITEMS = {
  pistol: { id: 'pistol', name: '手槍', width: 2, height: 1, type: 'weapon' },
  rifle: { id: 'rifle', name: '步槍', width: 4, height: 2, type: 'weapon' }
};

let currentUser = {
  stash: [],
  equipped: {
    weapon: null,
    backpack: { type: null, items: [] }
  },
  unlocked_stash_cells: 40
};

// Simplified space finding mock for testing
function findFreeStashSpace(w, h) {
  // Let's implement a real grid search to simulate stash layout
  const rows = 10; // 10 rows for simplicity in test
  const cols = 8;
  const grid = Array(rows).fill(null).map(() => Array(cols).fill(false));

  // Mark occupied cells
  currentUser.stash.forEach(item => {
    const info = ITEMS[item.type];
    for (let r = 0; r < info.height; r++) {
      for (let c = 0; c < info.width; c++) {
        if (item.y + r < rows && item.x + c < cols) {
          grid[item.y + r][item.x + c] = true;
        }
      }
    }
  });

  // Find first fitting spot
  for (let r = 0; r <= rows - h; r++) {
    for (let c = 0; c <= cols - w; c++) {
      let fit = true;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (grid[r + y][c + x]) {
            fit = false;
            break;
          }
        }
        if (!fit) break;
      }
      if (fit) {
        return { x: c, y: r };
      }
    }
  }
  return null;
}

// Mock UI update triggers
let announcements = [];
let savedDataCalled = false;
function showAnnouncement(msg, type) {
  announcements.push({ msg, type });
}
function saveLobbyData() {
  savedDataCalled = true;
}

// Function to simulate Equipping via Context Menu
function simulateCtxEquip(contextActiveItem, contextActiveLocation) {
  const info = ITEMS[contextActiveItem.type];
  let targetSlot = null;
  if (info.type === 'weapon') targetSlot = 'weapon';

  if (targetSlot) {
    const oldItem = currentUser.equipped[targetSlot];
    if (oldItem && oldItem.type !== null) {
      // Slot is occupied, we must swap
      if (contextActiveLocation === 'stash') {
        // Temporarily remove new item from stash to free its grid space
        currentUser.stash = currentUser.stash.filter(it => it.id !== contextActiveItem.id);
        const oldInfo = ITEMS[oldItem.type];
        const space = findFreeStashSpace(oldInfo.width, oldInfo.height);
        if (space) {
          currentUser.stash.push({
            id: oldItem.id,
            type: oldItem.type,
            x: space.x,
            y: space.y,
            count: oldItem.count
          });
          currentUser.equipped[targetSlot] = contextActiveItem;
          saveLobbyData();
          showAnnouncement('已成功替換並裝備 ' + info.name, 'success');
        } else {
          // Restore the new item to stash
          currentUser.stash.push(contextActiveItem);
          showAnnouncement('倉庫空間不足，無法替換物品！', 'error');
        }
      }
    } else {
      // Slot is empty, just equip
      if (contextActiveLocation === 'stash') {
        currentUser.stash = currentUser.stash.filter(it => it.id !== contextActiveItem.id);
      }
      currentUser.equipped[targetSlot] = contextActiveItem;
      saveLobbyData();
      showAnnouncement('已裝備 ' + info.name, 'success');
    }
  }
}

// Test 1: Equip on empty slot
console.log('\nTest 1: Equip rifle on empty slot');
currentUser.stash = [{ id: 'rifle-1', type: 'rifle', x: 0, y: 0, count: 1 }];
currentUser.equipped.weapon = null;
announcements = [];
savedDataCalled = false;

simulateCtxEquip(currentUser.stash[0], 'stash');

console.log('   Equipped Weapon:', currentUser.equipped.weapon ? currentUser.equipped.weapon.type : 'none');
console.log('   Stash Count (expect 0):', currentUser.stash.length);
console.log('   Announcements:', JSON.stringify(announcements));
if (currentUser.equipped.weapon.type !== 'rifle' || currentUser.stash.length !== 0) {
  throw new Error('Equip on empty slot failed');
}

// Test 2: Swap equipped pistol with rifle in stash (Stash has enough space)
console.log('\nTest 2: Swap equipped pistol with rifle in stash');
currentUser.equipped.weapon = { id: 'pistol-1', type: 'pistol', count: 1 };
currentUser.stash = [{ id: 'rifle-1', type: 'rifle', x: 0, y: 0, count: 1 }];
announcements = [];
savedDataCalled = false;

simulateCtxEquip(currentUser.stash[0], 'stash');

console.log('   Equipped Weapon:', currentUser.equipped.weapon ? currentUser.equipped.weapon.type : 'none');
console.log('   Stash Items:', JSON.stringify(currentUser.stash));
console.log('   Announcements:', JSON.stringify(announcements));

const stashPistol = currentUser.stash.find(it => it.type === 'pistol');
if (currentUser.equipped.weapon.type !== 'rifle' || !stashPistol) {
  throw new Error('Swap failed');
}
console.log('-> PASS: Swap succeeded! Rifle is equipped, pistol returned to stash at coordinate x:', stashPistol.x, 'y:', stashPistol.y);

// Test 3: Swap when Stash is full
console.log('\nTest 3: Swap when Stash has no space for old item');
currentUser.equipped.weapon = { id: 'pistol-1', type: 'pistol', count: 1 }; // occupies 2x1
// Fill the stash completely with mock items so no 2x1 space is free
// Stash is 8x10. Let's make every cell occupied.
currentUser.stash = [{ id: 'rifle-1', type: 'rifle', x: 0, y: 0, count: 1 }]; // 4x2
for (let y = 0; y < 10; y++) {
  for (let x = 0; x < 8; x++) {
    // Fill except where rifle-1 is (0,0 to 3,1)
    if (x < 4 && y < 2) continue;
    currentUser.stash.push({ id: `fill-${x}-${y}`, type: 'pistol', x, y, count: 1 }); // 2x1 is size of pistol
  }
}
announcements = [];
savedDataCalled = false;

// Attempt swap (pistol-1 is equipped, rifle-1 is in stash. Swapping means putting pistol-1 (2x1) in stash where rifle-1 (4x2) was)
// Since rifle-1 was occupying 4x2, temporarily removing rifle-1 leaves a 4x2 space.
// 2x1 pistol will fit in 4x2 space!
// Let's fill the stash completely so that even if rifle-1 is removed, the remaining space does NOT fit the pistol (e.g. fill all cells, and rifle-1 is the only item in stash)
currentUser.stash = [{ id: 'rifle-1', type: 'rifle', x: 0, y: 0, count: 1 }];
// Fill all other cells with 1x1 imaginary items (so no 2x1 pistol can fit even if rifle-1 is removed)
// Actually, if rifle-1 (4x2) is removed, it leaves an empty 4x2 space which CAN fit a 2x1 pistol.
// So let's make the rifle-1 be a 1x1 dummy, but we want to swap it with a larger weapon (e.g. rifle) already equipped.
// Let's equip rifle-1 (4x2). Stash has a 1x1 dummy weapon (e.g. pistol, 2x1).
// If we swap equipped rifle (4x2) with stash pistol (2x1):
// Temporarily removing pistol (2x1) leaves 2x1 space. But the equipped rifle (4x2) needs a 4x2 space in stash.
// If the rest of the stash is filled, the 4x2 rifle won't fit!
currentUser.equipped.weapon = { id: 'rifle-1', type: 'rifle', count: 1 }; // occupies 4x2
currentUser.stash = [{ id: 'pistol-1', type: 'pistol', x: 0, y: 0, count: 1 }]; // occupies 2x1
// Fill all other cells in stash (x >= 2 or y >= 1) with 1x1 dummies
for (let y = 0; y < 10; y++) {
  for (let x = 0; x < 8; x++) {
    if (x < 2 && y < 1) continue; // this is where pistol-1 is
    // Let's put a mock 1x1 item in every cell
    currentUser.stash.push({ id: `dummy-${x}-${y}`, type: 'pistol', x, y, count: 1 }); // actually pistol is 2x1, so this is overlapping but it's just to block space
  }
}

announcements = [];
simulateCtxEquip(currentUser.stash[0], 'stash'); // equip pistol-1

console.log('   Equipped Weapon (expect rifle):', currentUser.equipped.weapon ? currentUser.equipped.weapon.type : 'none');
console.log('   Announcements (expect error):', JSON.stringify(announcements));
if (currentUser.equipped.weapon.type !== 'rifle') {
  throw new Error('Swap should have failed and kept rifle equipped');
}
console.log('-> PASS: Correctly blocked swap due to full stash.');

console.log('\n--- ALL EQUIPPED SWAP TEST CASES PASSED ---');
