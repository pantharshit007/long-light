import fs from 'node:fs';
import { createHost, addresses } from './server.js';
import { unpack } from './pack.js';

const server = createHost(__GAME_HTML__, unpack(fs.readFileSync(__filename)));
const port = Number(process.env.PORT || 8787);
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? 'Port already in use. Stop the other host or set PORT to another number.' : e.message);
  process.exit(1);
});
server.listen(port, '0.0.0.0', () => {
  console.log('\nLong Light   /   LAN race\n');
  for (const ip of [...addresses(), '127.0.0.1']) console.log('  http://' + ip + ':' + server.address().port);
  console.log('\nOpen a link above and create a room. Friends on the same Wi-Fi can scan your room QR code.\nKeep this window open while racing. Press Ctrl+C to stop.\n');
});
