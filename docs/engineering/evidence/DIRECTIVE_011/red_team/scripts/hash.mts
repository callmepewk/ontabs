import { hashPassword } from '/home/claude/redteam/src/server/auth.ts';
import fs from 'node:fs';
const f='/tmp/redteam-c/store.json'; const d=JSON.parse(fs.readFileSync(f,'utf8'));
const u=d.users.find((x:any)=>x.id==='usr_real_conflict'); const {hash,salt}=hashPassword('RealPass!2026'); u.passwordHash=hash; u.salt=salt;
d.songs.push({id:'song_real_conflict_1',userId:'usr_real_conflict',title:'mine',artist:'me',status:'ready',instrument:'guitar',createdAt:'x',updatedAt:'x'});
fs.writeFileSync(f, JSON.stringify(d)); fs.writeFileSync('/tmp/redteam-c/before.json', JSON.stringify(d));
