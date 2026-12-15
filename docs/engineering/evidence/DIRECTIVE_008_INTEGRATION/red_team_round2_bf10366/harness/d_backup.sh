#!/bin/bash
# Property 13/14: ops backup / restore-verify against temp fixture roots (run from the git-archive work copy).
set -u
W=/home/claude/redteam_out_r2/work
OUT=/home/claude/redteam_out_r2/raw/D_backup
rm -rf $OUT; mkdir -p $OUT
export ONTABS_OPS_OUT=$OUT/opsout
T=$(mktemp -d /tmp/rt-ops-XXXX)
OPS="node $W/node_modules/tsx/dist/cli.mjs $W/scripts/ops/ontabs-ops.mts"
log(){ echo "### $*" | tee -a $OUT/log.txt; }
run(){ log "CMD: $*"; (cd $W && eval "$@") >> $OUT/log.txt 2>&1; echo "exit=$?" | tee -a $OUT/log.txt; }

# sentinel on the work copy's real-data paths (must stay untouched)
sha256sum $W/data/ontabs-store.json $W/uploads/audio/SENTINEL.mp3 > $OUT/sentinel_before.txt

# fixture root with a valid store produced by the app's own Database class
mkdir -p $T/root/data $T/root/uploads/audio $T/dest
(cd $W && ONTABS_DB_PATH=$T/root/data/ontabs-store.json node node_modules/tsx/dist/cli.mjs -e "import('./src/server/db.ts').then(m=>{const d=new m.Database(process.env.ONTABS_DB_PATH);d.createUser({id:'usr_fx',email:'fx@rt.test',role:'user',passwordHash:'x',salt:'y',createdAt:'',updatedAt:''});console.log('fixture ok')})") >> $OUT/log.txt 2>&1
echo audio > $T/root/uploads/audio/song_fx.wav
echo testfixture > $T/root/data/test-fixture.json

log "1. backup valid fixture"; run "$OPS backup --root $T/root --dest $T/dest --keep 2"
log "2. restore-verify latest"; run "$OPS restore-verify --dest $T/dest"
B1=$(ls -d $T/dest/ontabs-backup-* | head -1)
log "2b. test-* fixture excluded from backup:"; ls -R $B1 >> $OUT/log.txt

log "3. tamper a file in the backup -> must FAIL"
cp -a $B1 $T/tampered; echo hacked >> $T/tampered/uploads/audio/song_fx.wav
run "$OPS restore-verify --from $T/tampered"

log "4. backup of an INVALID (corrupt) store with a consistent manifest -> should FAIL"
mkdir -p $T/root2/data $T/dest2; printf '{"users":[{"id":"u1"' > $T/root2/data/ontabs-store.json
run "$OPS backup --root $T/root2 --dest $T/dest2"
run "$OPS restore-verify --dest $T/dest2"

log "5. retention: foreign folders, partial backup, folder without manifest"
mkdir -p $T/dest/mydocs $T/dest/ontabs-backup-2020-01-01T00-00-00-000Z $T/dest/ontabs-backup-2021-01-01T00-00-00-000Z.partial
echo precious > $T/dest/mydocs/file.txt; echo precious > $T/dest/ontabs-backup-2020-01-01T00-00-00-000Z/file.txt; echo partial > $T/dest/ontabs-backup-2021-01-01T00-00-00-000Z.partial/file.txt
sleep 1; run "$OPS backup --root $T/root --dest $T/dest --keep 2"
sleep 1; run "$OPS backup --root $T/root --dest $T/dest --keep 2"
sleep 1; run "$OPS backup --root $T/root --dest $T/dest --keep 2"
log "dest listing after 4 backups with keep=2:"; ls -la $T/dest >> $OUT/log.txt
log "foreign files still present?"; ls $T/dest/mydocs/file.txt $T/dest/ontabs-backup-2020-01-01T00-00-00-000Z/file.txt $T/dest/ontabs-backup-2021-01-01T00-00-00-000Z.partial/file.txt >> $OUT/log.txt 2>&1; echo "foreign_check_exit=$?" >> $OUT/log.txt

log "6. future-dated manifest -> skip-if-recent forever"
mkdir -p $T/dest3/ontabs-backup-2999-01-01T00-00-00-000Z
echo '{"kind":"ONTABS_BACKUP","createdAt":"2999-01-01T00:00:00.000Z","files":{}}' > $T/dest3/ontabs-backup-2999-01-01T00-00-00-000Z/backup-manifest.json
run "$OPS backup --root $T/root --dest $T/dest3 --skip-if-recent-hours 24"

log "7. manifest path traversal on restore-verify (malicious backup folder)"
mkdir -p $T/evil/data

node -e "const fs=require('fs');const p=require('path');const rel='../escape_NEW_file_written_outside_sandbox.txt';fs.mkdirSync('$T/evil2/x',{recursive:true});fs.writeFileSync(p.join('$T/evil2',rel),'payload');const h=require('crypto').createHash('sha256').update('payload').digest('hex');fs.writeFileSync('$T/evil2/backup-manifest.json',JSON.stringify({kind:'ONTABS_BACKUP',createdAt:new Date().toISOString(),files:{[rel]:h}}))"
ls /tmp/escape_NEW_file_written_outside_sandbox.txt 2>/dev/null && echo "PRE-EXISTING?!"
run "$OPS restore-verify --from $T/evil2"
log "file written outside the restore sandbox (expected in os.tmpdir() root):"; ls -la /tmp/escape_NEW_file_written_outside_sandbox.txt >> $OUT/log.txt 2>&1; echo "escape_exit=$?" >> $OUT/log.txt
rm -f /tmp/escape_NEW_file_written_outside_sandbox.txt

log "8. sentinel (work copy real-data paths) unchanged?"
sha256sum -c $OUT/sentinel_before.txt >> $OUT/log.txt 2>&1; echo "sentinel_exit=$?" >> $OUT/log.txt
ls $W/artifacts 2>/dev/null >> $OUT/log.txt; echo "artifacts_dir_exists_exit=$?" >> $OUT/log.txt
echo "TMP=$T" >> $OUT/log.txt
