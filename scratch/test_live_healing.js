const { DatabaseSync } = require('node:sqlite');
const io = require('socket.io-client');

const dbPath = 'e:/test/TACOFU/redzone.db';
const db = new DatabaseSync(dbPath);

async function runTest() {
  const username = 'test_heal_' + Math.floor(Math.random() * 100000);
  const password = 'testpassword';

  console.log(`\n1. Registering user: ${username}`);
  const registerRes = await fetch('http://localhost:3000/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const registerData = await registerRes.json();
  if (!registerData.success) throw new Error('Registration failed');

  console.log('2. Fetching user ID by logging in...');
  const loginRes = await fetch('http://localhost:3000/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const userData = await loginRes.json();
  const userId = userData.id;
  console.log('Logged in user ID:', userId);

  console.log('3. Setting up user equipped items in DB with Jesus Amulet and Bandage in pocket1...');
  const equipped = {
    helmet: null,
    armor: null,
    weapon: null,
    backpack: { type: null, items: [] },
    pocket1: { id: 'test-med-1', type: 'bandage', count: 3 },
    pocket2: null,
    ammo: null,
    quick1: null,
    quick2: null,
    quick3: null,
    quick4: null,
    quick5: null,
    accessory: { id: 'test-amulet-1', type: 'amulet_jesus', count: 1 }
  };
  db.prepare('UPDATE users SET equipped_json = ? WHERE id = ?').run(JSON.stringify(equipped), userId);

  console.log('4. Connecting Socket.io client...');
  const socket = io('http://localhost:3000', {
    transports: ['websocket']
  });

  socket.on('connect', () => {
    console.log('Socket connected! Entering raid...');
    socket.emit('enter_raid', { userId, mapId: 'map1' });
  });

  socket.on('error_msg', (data) => {
    console.error('Socket received error:', data);
  });

  let joinedRaidData = null;
  socket.on('joined_raid', (data) => {
    joinedRaidData = data;
    console.log('Joined Raid! Initial health:', data.health, 'Max health:', data.maxHealth);
    
    if (data.maxHealth !== 150) {
      console.error('ERROR: maxHealth is not 150 after entering raid with Jesus Amulet!');
      process.exit(1);
    }
    if (data.health !== 150) {
      console.error('ERROR: health is not 150 on entry!');
      process.exit(1);
    }

    console.log('Using medical item (bandage) in raid...');
    socket.emit('use_med_in_raid', { itemId: 'test-med-1', slot: 'pocket1' });
  });

  socket.on('use_med_start', (data) => {
    console.log('Healing started:', data);
  });

  let healCompleteReceived = false;
  socket.on('heal_complete', (data) => {
    healCompleteReceived = true;
    console.log('Heal complete received!', data);
    console.log(`Final Health: ${data.health}`);

    if (data.health === 150) {
      console.log('\nSUCCESS: Health stayed at 150 and did not drop or clamp to 100!');
      socket.disconnect();
      process.exit(0);
    } else {
      console.error(`\nFAILURE: Health was clamped/dropped to ${data.health}!`);
      socket.disconnect();
      process.exit(1);
    }
  });

  // Timeout guard
  setTimeout(() => {
    if (!healCompleteReceived) {
      console.error('TIMEOUT: Did not receive heal_complete event within 5 seconds');
      socket.disconnect();
      process.exit(1);
    }
  }, 5000);
}

runTest().catch(err => {
  console.error('Test threw an error:', err);
  process.exit(1);
});
