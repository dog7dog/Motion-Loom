#!/usr/bin/env node
// MODの署名ツール（ECDSA P-256 + SHA-256）。アプリのインストール時の署名確認（AppCore/mod/signing.js）と対になる。
//
//   node tools/mod-sign.mjs keygen <名前>                              鍵を作る（<名前>.private.pem と <名前>.public.json）
//   node tools/mod-sign.mjs sign <MODのフォルダ または .zip> --key <名前>.private.pem [--publisher "発行元の名前"] [--out 出力.zip]
//   node tools/mod-sign.mjs verify <.zip>                              署名を確かめて、鍵の指紋を表示する
//   node tools/mod-sign.mjs hash <.zip>                                ZIPの SHA-256 を表示する（配布ページに載せる用）
//
//   必要なもの: Node.js 18 以上、ZIPの読み書きに jszip（npm i jszip）。
//   秘密鍵（.private.pem）は他人に渡さず、MODのZIPや公開リポジトリに入れないこと。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HEAD = 'WAM-MOD-SIGNATURE-1';
const die = msg => { console.error('エラー: ' + msg); process.exit(1); };
let JSZip; try { JSZip = require('jszip'); } catch (e) { die('jszip が見つかりません。`npm i jszip` を実行してください'); }

const args = process.argv.slice(2), cmd = args.shift();
const opt = n => { const i = args.indexOf('--' + n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const isJunk = p => p.startsWith('__MACOSX/') || p.split('/').pop().startsWith('.');
const shortFp = fp => fp.slice(0, 16).toUpperCase().match(/.{4}/g).join(' ');
// アプリ側（signing.js の buildPayload）と同じ組み立て
const buildPayload = (id, publisher, entries) => HEAD + '\nid: ' + id + '\npublisher: ' + (publisher || '') + '\n'
  + entries.slice().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map(e => e.hash + '  ' + e.path + '\n').join('');

async function loadZip(input) {
  if (fs.statSync(input).isDirectory()) {
    const zip = new JSZip();
    const walk = (dir, rel) => fs.readdirSync(dir, { withFileTypes: true }).forEach(d => {
      const r = rel + d.name, full = path.join(dir, d.name);
      if (d.isDirectory()) { if (!isJunk(r + '/x')) walk(full, r + '/'); } else if (!isJunk(r)) zip.file(r, fs.readFileSync(full));
    });
    walk(input, '');
    return zip;
  }
  return JSZip.loadAsync(fs.readFileSync(input));
}
function findRoot(zip) {
  for (const name of ['mod.json', 'manifest.json']) {
    if (zip.file(name)) return { prefix: '', name };
    const hit = Object.keys(zip.files).find(k => k.endsWith('/' + name) && !zip.files[k].dir && !isJunk(k));
    if (hit) return { prefix: hit.slice(0, hit.lastIndexOf('/') + 1), name };
  }
  die('mod.json（または manifest.json）が見つかりません');
}
async function entriesOf(zip, prefix) {
  const out = [], jobs = [];
  zip.forEach((rel, entry) => {
    if (entry.dir || isJunk(rel) || (prefix && !rel.startsWith(prefix))) return;
    const p = rel.slice(prefix.length); if (p === 'signature.json') return;
    jobs.push(entry.async('nodebuffer').then(b => out.push({ path: p, hash: sha256(b) })));
  });
  await Promise.all(jobs); return out;
}

if (cmd === 'keygen') {
  const name = args[0] || die('鍵の名前を指定してください（例: keygen mykey）');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const fp = sha256(spki);
  fs.writeFileSync(name + '.private.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  fs.writeFileSync(name + '.public.json', JSON.stringify({ alg: 'ECDSA-P256-SHA256', publicKey: spki.toString('base64'), fingerprint: fp }, null, 2) + '\n');
  console.log('鍵を作りました: ' + name + '.private.pem（秘密鍵・人に渡さない） / ' + name + '.public.json（公開してよい）');
  console.log('鍵の指紋: ' + shortFp(fp) + '\n全体: ' + fp + '\n配布ページに指紋を載せておくと、利用者が見比べられます。');
} else if (cmd === 'sign') {
  const input = args.shift() || die('MODのフォルダまたは .zip を指定してください');
  const keyPath = opt('key') || die('--key <秘密鍵.pem> を指定してください');
  const publisher = opt('publisher') || '';
  const out = opt('out') || (fs.statSync(input).isDirectory() ? input.replace(/\/+$/, '') + '.zip' : input.replace(/\.zip$/i, '') + '-signed.zip');
  const key = crypto.createPrivateKey(fs.readFileSync(keyPath));
  if (key.asymmetricKeyDetails.namedCurve !== 'prime256v1') die('鍵は P-256（prime256v1）である必要があります');
  const zip = await loadZip(input), root = findRoot(zip);
  const manifest = JSON.parse(await zip.file(root.prefix + root.name).async('text'));
  if (!manifest.id) die('mod.json に id がありません');
  const entries = await entriesOf(zip, root.prefix);
  const sig = crypto.sign('sha256', Buffer.from(buildPayload(manifest.id, publisher, entries), 'utf8'), { key, dsaEncoding: 'ieee-p1363' });
  const spki = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' });
  zip.file(root.prefix + 'signature.json', JSON.stringify({ format: 1, alg: 'ECDSA-P256-SHA256', publisher, publicKey: spki.toString('base64'), signature: sig.toString('base64') }, null, 2) + '\n');
  fs.writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log('署名しました: ' + out + '（' + entries.length + ' ファイル）\n鍵の指紋: ' + shortFp(sha256(spki)) + '\nZIPの SHA-256: ' + sha256(fs.readFileSync(out)));
} else if (cmd === 'verify') {
  const input = args[0] || die('.zip を指定してください');
  const zip = await loadZip(input), root = findRoot(zip);
  const manifest = JSON.parse(await zip.file(root.prefix + root.name).async('text'));
  const sf = zip.file(root.prefix + 'signature.json');
  if (!sf) { console.log('署名はありません'); process.exit(2); }
  const s = JSON.parse(await sf.async('text'));
  const entries = await entriesOf(zip, root.prefix);
  const pub = crypto.createPublicKey({ key: Buffer.from(s.publicKey, 'base64'), format: 'der', type: 'spki' });
  const ok = crypto.verify('sha256', Buffer.from(buildPayload(manifest.id, s.publisher, entries), 'utf8'), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s.signature, 'base64'));
  const fp = sha256(Buffer.from(s.publicKey, 'base64'));
  console.log(ok ? '署名は正しい' : '署名が一致しません（中身が書き換えられたか、署名が壊れています）');
  console.log('発行元: ' + (s.publisher || '（名前なし）') + '\n鍵の指紋: ' + shortFp(fp) + '\n全体: ' + fp);
  process.exit(ok ? 0 : 1);
} else if (cmd === 'hash') {
  console.log(sha256(fs.readFileSync(args[0] || die('.zip を指定してください'))));
} else {
  console.log('使い方:\n  keygen <名前>\n  sign <フォルダ|.zip> --key <秘密鍵.pem> [--publisher 名前] [--out 出力.zip]\n  verify <.zip>\n  hash <.zip>');
  process.exit(cmd ? 1 : 0);
}
