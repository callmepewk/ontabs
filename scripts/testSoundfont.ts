import fs from 'fs';

const content = fs.readFileSync('public/soundfonts/acoustic_guitar_nylon.js', 'utf8');
console.log('File size:', content.length);
const matches = content.match(/"([A-G][b#]?[0-9])":\s*"data:audio\/mp3;base64,([^"]+)"/g);
console.log('Total notes parsed in soundfont:', matches ? matches.length : 0);
if (matches && matches.length > 0) {
  const first = matches[0];
  const noteName = first.split('":')[0].replace('"', '');
  console.log('Sample note:', noteName);
}
