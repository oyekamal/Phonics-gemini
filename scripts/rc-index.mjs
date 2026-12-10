// Writes public/rc/index.json: the list of shipped comparison clips (human-*, jugnu-*), so the app only
// requests files that exist. Run after adding clips: npm run rc-index
import fs from 'node:fs';
const dir = new URL('../public/rc/', import.meta.url);
const names = fs
  .readdirSync(dir)
  .filter((f) => /^(human|jugnu)-[A-Za-z0-9_-]+\.mp3$/.test(f))
  .map((f) => f.replace(/\.mp3$/, ''))
  .sort();
fs.writeFileSync(new URL('index.json', dir), JSON.stringify(names) + '\n');
console.log(`rc/index.json: ${names.length} clips`);
