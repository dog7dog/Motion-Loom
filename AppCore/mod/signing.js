// ══════════════════════════════════════════════════════════════
// MODのチェックサムと署名の確認
//
//   ・チェックサム: インストールするZIPの SHA-256。配布元が公開した値と見比べられる。
//   ・署名: ECDSA（P-256 / secp256r1）＋ SHA-256。ZIPのルートに signature.json を置く。
//       { "format": 1, "alg": "ECDSA-P256-SHA256", "publisher": "発行元の名前",
//         "publicKey": "公開鍵（SPKI DER の base64）", "signature": "署名（r||s 64バイトの base64）" }
//     署名するのは、次の文字列（UTF-8）:
//         WAM-MOD-SIGNATURE-1\n
//         id: <mod.json の id>\n
//         publisher: <発行元の名前>\n
//         <各ファイルの SHA-256（16進）>  <ZIP内の相対パス>\n   （パスの昇順。signature.json・__MACOSX・「.」で始まるファイルは除く）
//     つまり、MODの全ファイルとidと発行元が、鍵の持ち主のものだと確かめられる（1文字でも変わると不正になる）。
//   ・「鍵の持ち主が誰か」は、この仕組みだけでは分からない。公開鍵の指紋（SHA-256）を、配布元の公開した値と
//     見比べるか、信頼する発行元として登録する（TOFU: 初めて見た鍵を覚え、以後の更新で鍵が変わったら警告する）。
//   ・署名のないMODも、これまでどおり入れられる（署名は任意）。署名があって不正なときだけ、入れるのを止める。
//   ・署名の作成・検証のコマンドラインツールは tools/mod-sign.mjs。
// ══════════════════════════════════════════════════════════════
(function () {
  const HEAD = 'WAM-MOD-SIGNATURE-1';
  const TRUST_KEY = 'wamTrustedPublishers';
  const subtle = () => (window.crypto && window.crypto.subtle) || null;
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  const unb64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));
  const isJunk = path => path.startsWith('__MACOSX/') || path.split('/').pop().startsWith('.');

  async function sha256Hex(data) {
    const s = subtle(); if (!s) return null;
    return hex(await s.digest('SHA-256', data));
  }
  // 公開鍵の指紋の見やすい形（先頭16桁を4桁ずつ）。全体は fingerprint
  const shortFp = fp => (fp ? fp.slice(0, 16).toUpperCase().match(/.{4}/g).join(' ') : '');
  const buildPayload = (id, publisher, entries) =>
    HEAD + '\nid: ' + id + '\npublisher: ' + (publisher || '') + '\n' + entries.slice().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map(e => e.hash + '  ' + e.path + '\n').join('');

  // zip: JSZip、rootPrefix: mod.json があるフォルダ（ルートなら ''）、buffer: ZIP全体
  async function inspect(zip, rootPrefix, manifest, buffer) {
    const out = { status: 'none', sha256: null, size: buffer ? buffer.byteLength : 0 };
    if (!subtle()) { out.status = 'unavailable'; out.reason = 'このブラウザ（またはページの開き方）では、チェックサムと署名を確認できません'; return out; }
    out.sha256 = await sha256Hex(buffer);
    const sigEntry = zip.file(rootPrefix + 'signature.json');
    if (!sigEntry) return out;
    let sig;
    try { sig = JSON.parse(await sigEntry.async('text')); } catch (e) { return { ...out, status: 'invalid', reason: 'signature.json を読めません' }; }
    if (!sig || sig.format !== 1 || sig.alg !== 'ECDSA-P256-SHA256' || typeof sig.publicKey !== 'string' || typeof sig.signature !== 'string') {
      return { ...out, status: 'invalid', reason: 'signature.json の形式が合いません（format 1 / ECDSA-P256-SHA256 のみ対応）' };
    }
    try {
      const entries = [];
      const jobs = [];
      zip.forEach((rel, entry) => {
        if (entry.dir || isJunk(rel) || (rootPrefix && !rel.startsWith(rootPrefix))) return;
        const path = rel.slice(rootPrefix.length);
        if (path === 'signature.json') return;
        jobs.push(entry.async('uint8array').then(async bytes => { entries.push({ path, hash: await sha256Hex(bytes) }); }));
      });
      await Promise.all(jobs);
      const payload = new TextEncoder().encode(buildPayload(manifest.id, sig.publisher || '', entries));
      const spki = unb64(sig.publicKey);
      const key = await subtle().importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(sig.signature), payload);
      if (!ok) return { ...out, status: 'invalid', reason: '署名が一致しません。MODの中身が書き換えられたか、署名が壊れています' };
      const fingerprint = await sha256Hex(spki);
      return { ...out, status: 'valid', fingerprint, publisher: String(sig.publisher || ''), publicKey: sig.publicKey };
    } catch (e) { return { ...out, status: 'invalid', reason: '署名を確認できませんでした: ' + e.message }; }
  }

  // ── 信頼する発行元（利用者のブラウザに保存）──────────────
  const loadTrust = () => { try { const o = JSON.parse(localStorage.getItem(TRUST_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  const saveTrust = o => { try { localStorage.setItem(TRUST_KEY, JSON.stringify(o)); } catch (e) { /* noop */ } };

  window.mlcModSign = {
    HEAD, inspect, sha256Hex, shortFp, buildPayload,
    isTrusted: fp => !!(fp && Object.prototype.hasOwnProperty.call(loadTrust(), fp)),
    trustedName: fp => (loadTrust()[fp] || {}).name || '',
    trust(fp, name) { const t = loadTrust(); t[fp] = { name: String(name || ''), addedAt: Date.now() }; saveTrust(t); },
    untrust(fp) { const t = loadTrust(); delete t[fp]; saveTrust(t); },
    listTrusted: () => loadTrust()
  };
})();
