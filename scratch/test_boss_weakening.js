const fs = require('fs');

console.log('--- STARTING BOSS WEAKENING TESTS ---');

// Mock ITEMS
const ITEMS = {
  machine_gun: { id: 'machine_gun', name: '機關槍', useTime: 1000, shootCooldown: 300 }
};

let shotCount = 0;
function botShoot(mapId, bot, player) {
  shotCount++;
  bot.shootCooldown = 300;
}

// Emulate bot chase tick for Boss Hong
function updateBossHongChase(bot, p, check) {
  // Reset timer if state isn't chase
  if (bot.state !== 'chase') {
    bot.hongAimTime = 0;
    return;
  }

  if (bot.shootCooldown > 0) {
    bot.shootCooldown -= 50;
  }

  // Visual contact check (equivalent to !check.hit)
  if (!check.hit) {
    bot.hongAimTime = (bot.hongAimTime || 0) + 50;
    if (bot.hongAimTime >= 1000) {
      if (bot.shootCooldown <= 0) {
        botShoot('map2', bot, p);
      }
    }
  } else {
    bot.hongAimTime = 0;
  }
}

// Test 1: Accumulate aim time and trigger shoot after 1 second
console.log('\nTest 1: Boss Hong target visible continuously (1000ms delay test)');
shotCount = 0;
const boss = {
  name: 'BOSS-洪偉能',
  state: 'chase',
  shootCooldown: 0,
  hongAimTime: 0
};
const player = { x: 100, y: 100 };
let check = { hit: false }; // clear visual path

// Simulate tick updates (every 50ms)
for (let t = 50; t <= 1200; t += 50) {
  updateBossHongChase(boss, player, check);
  
  if (t < 1000) {
    if (shotCount > 0) {
      throw new Error(`Boss shot prematurely at t = ${t}ms (should wait 1000ms)`);
    }
  } else if (t === 1000) {
    if (shotCount !== 1) {
      throw new Error(`Boss should have shot exactly once at t = 1000ms, shotCount = ${shotCount}`);
    }
    console.log(`   t = 1000ms: Boss successfully shot (shotCount = ${shotCount})`);
  }
}
console.log(`   Final aim time accumulated: ${boss.hongAimTime}ms`);
console.log('-> PASS: Boss waits exactly 1 second of continuous visual contact before firing.');

// Test 2: Visual contact break resets aim time
console.log('\nTest 2: Visual contact breaks at 500ms (aim time reset test)');
shotCount = 0;
boss.hongAimTime = 0;
boss.shootCooldown = 0;

for (let t = 50; t <= 1200; t += 50) {
  if (t === 500) {
    check.hit = true; // wall blocking visual path
  } else {
    check.hit = false;
  }

  updateBossHongChase(boss, player, check);
  
  if (t === 500) {
    console.log(`   t = 500ms (Visual Lost): hongAimTime is reset to: ${boss.hongAimTime}ms`);
    if (boss.hongAimTime !== 0) {
      throw new Error('Aim time should have reset to 0 upon visual block');
    }
  }

  if (shotCount > 0) {
    throw new Error(`Boss should not have shot because visual path was broken, shotCount = ${shotCount}`);
  }
}
console.log('-> PASS: Visual contact breakage successfully resets the aim timer to 0.');

console.log('\n--- ALL BOSS WEAKENING TEST CASES PASSED ---');
