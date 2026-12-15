import { Client } from './lib.mjs';
const d=new Client(); await d.login('demo@ontabs.local','1234');
let r=await d.req('GET','/api/songs/song_demo_riff_pentatonica_em'); console.log('song', r.status, 'tab:', r.json?.tab);
r=await d.req('GET','/api/tabs/tab_demo_riff_pentatonica_em'); console.log('tab', r.status);
