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
const recalculatePlayerStats_code = extractFunction(serverContent, 'recalculatePlayerStats');

// Context and Sandboxing
const sandbox = {
  ITEMS: null,
  recalculatePlayerStats: null
};

new Function('exports', 'sandbox', `
  with (sandbox) {
    ${ITEMS_code}
    ${recalculatePlayerStats_code}
    
    exports.ITEMS = ITEMS;
    exports.recalculatePlayerStats = recalculatePlayerStats;
  }
`)(sandbox, sandbox);

const { ITEMS, recalculatePlayerStats } = sandbox;

console.log('--- STARTING HEALING BUG TESTS ---');

let emitCount = 0;
let lastEmitData = null;

const createMockPlayer = (hasJesusAmulet) => {
  const p = {
    level: 1,
    health: 100,
    maxHealth: 100,
    equipped: {
      accessory: hasJesusAmulet ? { type: 'amulet_jesus' } : null
    },
    usingMed: false,
    medTimer: 0,
    medType: null,
    socket: {
      emit: (event, data) => {
        if (event === 'heal_complete') {
          emitCount++;
          lastEmitData = data;
        }
      }
    }
  };
  recalculatePlayerStats(p);
  return p;
};

// Simulate the tick heal action block from server.js
function runHealTick(p) {
  if (p.usingMed) {
    p.medTimer -= 50;
    if (p.medTimer <= 0) {
      p.usingMed = false;
      const itemInfo = ITEMS[p.medType];
      if (itemInfo) {
        p.health = Math.min(p.maxHealth, p.health + itemInfo.heal);
        p.socket.emit('heal_complete', { health: p.health });
      }
    }
  }
}

// Test 1: Player with Jesus Amulet (maxHealth 150) using Medkit (heal 80) starting from 80 HP
console.log('\nTest 1: Jesus Amulet (maxHealth=150) using Medkit starting from 80 HP');
emitCount = 0;
lastEmitData = null;
const p1 = createMockPlayer(true);
p1.health = 80;
p1.usingMed = true;
p1.medType = 'medkit';
p1.medTimer = ITEMS['medkit'].useTime; // e.g. 4000ms

// Simulate tick until heal completes
while (p1.usingMed) {
  runHealTick(p1);
}

console.log(`   Resulting Health: ${p1.health} / ${p1.maxHealth}`);
console.log(`   Heal Complete Emit Count: ${emitCount}`);
console.log(`   Emit Data:`, JSON.stringify(lastEmitData));

if (p1.health !== 150) {
  throw new Error(`Expected health to be 150, but got ${p1.health}`);
}
if (emitCount !== 1 || !lastEmitData || lastEmitData.health !== 150) {
  throw new Error(`Emit data is incorrect: expected 150`);
}
console.log('-> PASS: Correctly healed to 150/150.');

// Test 2: Player with Jesus Amulet (maxHealth 150) using Bandage (heal 30) starting from 140 HP
console.log('\nTest 2: Jesus Amulet (maxHealth=150) using Bandage starting from 140 HP');
emitCount = 0;
lastEmitData = null;
const p2 = createMockPlayer(true);
p2.health = 140;
p2.usingMed = true;
p2.medType = 'bandage';
p2.medTimer = ITEMS['bandage'].useTime;

while (p2.usingMed) {
  runHealTick(p2);
}

console.log(`   Resulting Health: ${p2.health} / ${p2.maxHealth}`);
if (p2.health !== 150) {
  throw new Error(`Expected health to be 150, but got ${p2.health}`);
}
console.log('-> PASS: Correctly clamped to maxHealth 150.');

// Test 3: Player without Jesus Amulet (maxHealth 100) using Medkit (heal 80) starting from 80 HP
console.log('\nTest 3: No Amulet (maxHealth=100) using Medkit starting from 80 HP');
emitCount = 0;
lastEmitData = null;
const p3 = createMockPlayer(false);
p3.health = 80;
p3.usingMed = true;
p3.medType = 'medkit';
p3.medTimer = ITEMS['medkit'].useTime;

while (p3.usingMed) {
  runHealTick(p3);
}

console.log(`   Resulting Health: ${p3.health} / ${p3.maxHealth}`);
if (p3.health !== 100) {
  throw new Error(`Expected health to be 100, but got ${p3.health}`);
}
console.log('-> PASS: Correctly clamped to maxHealth 100.');

console.log('\n--- ALL HEALING BUG TEST CASES PASSED ---');
