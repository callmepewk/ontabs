#!/bin/bash
# Round 2: RT-03/07/08 variants against bf10366 ops (temp roots only).
W=/home/claude/redteam_out_r2/work
OUT=/home/claude/redteam_out_r2/raw/D2_backup
rm -rf $OUT; mkdir -p $OUT
export ONTABS_OPS_OUT=$OUT/opsout
T=$(mktemp -d /tmp/rt2-ops-XXXX)
OPS="node $W/node_modules/tsx/dist/cli.mjs $W/scripts/ops/ontabs-ops.mts"
sha256sum $W/data/ontabs-store.json $W/uploads/audio/SENTINEL.mp3 > $OUT/sentinel_before.txt
summary(){ node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const i=s.indexOf("{\n");try{const j=JSON.parse(s.slice(i));console.log(j.status,JSON.stringify(j.details).slice(0,260))}catch{console.log("UNPARSED",s.slice(-300))}})'; }
case_store(){ # name, content-writer-cmd
  local name=$1; shift
  mkdir -p $T/$name/root/data $T/$name/dest
  eval "$@" > $T/$name/root/data/ontabs-store.json
  (cd $W && $OPS backup --root $T/$name/root --dest $T/$name/dest > /dev/null 2>&1)
  local r; r=$(cd $W && $OPS restore-verify --dest $T/$name/dest 2>/dev/null); local ec=$?
  echo "$name | restore-verify exit=$ec | $(echo "$r" | summary)" | tee -a $OUT/results.txt
}
case_store empty_file "printf ''"
case_store nul_bytes "head -c 4096 /dev/zero"
case_store truncated "printf '{\"users\":[{\"id\":\"u1\"'"
case_store bom_prefixed "printf '\xef\xbb\xbf{\"users\":[],\"songs\":[]}'"
case_store json_array "printf '[]'"
case_store users_object "printf '{\"users\":{},\"songs\":[]}'"
case_store empty_collections "printf '{\"users\":[],\"songs\":[]}'"
case_store garbage_elements "printf '{\"users\":[null,1,\"x\"],\"songs\":[null]}'"
case_store missing_tablatures "printf '{\"version\":1,\"users\":[{\"id\":\"usr_a\",\"email\":\"a@x\",\"passwordHash\":\"00\",\"salt\":\"00\"}],\"songs\":[]}'"
case_store sessions_object "printf '{\"version\":1,\"users\":[],\"songs\":[],\"tablatures\":[],\"sessions\":{\"a\":{\"token\":\"x\"}}}'"
# large valid store (~40 MB)
mkdir -p $T/large/root/data $T/large/dest
node -e 'const u=[];for(let i=0;i<120000;i++)u.push({id:"usr_"+i,email:"u"+i+"@x.test",passwordHash:"a".repeat(128),salt:"b".repeat(32),role:"user",createdAt:"2026-01-01"});require("fs").writeFileSync(process.argv[1],JSON.stringify({version:1,users:u,songs:[],tablatures:[],sessions:[]}))' $T/large/root/data/ontabs-store.json
ls -la $T/large/root/data/ontabs-store.json >> $OUT/results.txt
(cd $W && $OPS backup --root $T/large/root --dest $T/large/dest > /dev/null 2>&1)
S0=$(date +%s); r=$(cd $W && $OPS restore-verify --dest $T/large/dest 2>/dev/null); ec=$?; echo "large_40MB | exit=$ec | $(( $(date +%s)-S0 ))s | $(echo "$r" | summary)" | tee -a $OUT/results.txt
# RT-07: unsafe manifest paths
for rel in '../escape_r2.txt' 'data/../../escape_r2.txt' '/tmp/escape_r2_abs.txt' 'C:\\x.txt' 'data/./x' 'a//b'; do
  d=$T/evil_$(echo "$rel" | md5sum | cut -c1-6); mkdir -p $d
  node -e 'const fs=require("fs"),p=require("path");const [d,rel]=process.argv.slice(1);fs.writeFileSync(p.join(d,"backup-manifest.json"),JSON.stringify({kind:"ONTABS_BACKUP",createdAt:new Date().toISOString(),files:{[rel]:"0".repeat(64)}}))' "$d" "$rel"
  r=$(cd $W && $OPS restore-verify --from $d 2>/dev/null); echo "manifest_rel=$rel | exit=$? | $(echo "$r" | summary)" | tee -a $OUT/results.txt
done
ls /tmp/escape_r2.txt /tmp/escape_r2_abs.txt 2>&1 | tee -a $OUT/results.txt
# RT-08: future-dated manifest no longer blocks backups
mkdir -p $T/fut/root/data $T/fut/dest/ontabs-backup-2999-01-01T00-00-00-000Z
echo '{"users":[],"songs":[]}' > $T/fut/root/data/ontabs-store.json
echo '{"kind":"ONTABS_BACKUP","createdAt":"2999-01-01T00:00:00.000Z","files":{}}' > $T/fut/dest/ontabs-backup-2999-01-01T00-00-00-000Z/backup-manifest.json
r=$(cd $W && $OPS backup --root $T/fut/root --dest $T/fut/dest --skip-if-recent-hours 24 --keep 1 2>/dev/null); echo "future_manifest backup | exit=$? | $(echo "$r" | summary)" | tee -a $OUT/results.txt
ls $T/fut/dest | tee -a $OUT/results.txt
# sanity: valid fixture created by the app still PASSes; tampered still FAILs
mkdir -p $T/ok/root/data $T/ok/root/uploads/audio $T/ok/dest
(cd $W && ONTABS_DB_PATH=$T/ok/root/data/ontabs-store.json node node_modules/tsx/dist/cli.mjs -e "import('./src/server/db.ts').then(m=>{new m.Database(process.env.ONTABS_DB_PATH)})" >/dev/null 2>&1)
echo audio > $T/ok/root/uploads/audio/s.wav
(cd $W && $OPS backup --root $T/ok/root --dest $T/ok/dest >/dev/null 2>&1)
r=$(cd $W && $OPS restore-verify --dest $T/ok/dest 2>/dev/null); echo "valid_fixture | exit=$? | $(echo "$r" | summary)" | tee -a $OUT/results.txt
B=$(ls -d $T/ok/dest/ontabs-backup-*); echo x >> $B/uploads/audio/s.wav
r=$(cd $W && $OPS restore-verify --dest $T/ok/dest 2>/dev/null); echo "tampered | exit=$? | $(echo "$r" | summary)" | tee -a $OUT/results.txt
sha256sum -c $OUT/sentinel_before.txt | tee -a $OUT/results.txt
echo "TMP=$T" >> $OUT/results.txt
