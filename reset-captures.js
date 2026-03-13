import fs from 'fs';
import path from 'path';

const CAPTURES = 'C:/Users/eric/Videos/Captures';
const subfolders = ['keep', 'vendor', 'trade', 'unsure', 'other'];
let moved = 0;

for (const folder of subfolders) {
  const dir = path.join(CAPTURES, folder);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith('Diablo II')) {
      fs.renameSync(path.join(dir, file), path.join(CAPTURES, file));
      moved++;
    }
  }
}

console.log(`Moved ${moved} files back to captures root`);
