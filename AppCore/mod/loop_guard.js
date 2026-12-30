// ══════════════════════════════════════════════════════════════
// MODのブロックが作るコードの「ループの暴走」止め
//
//   MODのブロックが出すJS（action / value / condition / event の code・wrap、runtime）は、
//   プレビューや書き出したHTMLの中で、そのまま動きます。そこに while(true) {} のような終わらない
//   ループがあると、画面が固まったままになります。
//
//   そこで、そのコードの while(...) と for(a; b; c) の「条件」に、見張り役 __modLp(id, 条件) を差し込みます。
//   見張り役は、条件の値をそのまま返しつつ、同じループが「一度も他の処理に譲らないまま」
//   3秒以上回り続けたら、例外を投げて止めます（await を含むループは、譲るたびに数え直すので止まりません）。
//
//   ・字句解析で、文字列・テンプレート・コメント・正規表現の中身は触らない。
//   ・for…in / for…of / for await と、ループの中のループ以外（再帰、forEach、setInterval）は対象外。
//   ・解析できなかったときは、元のコードをそのまま返す（動かなくするより、保護なしを選ぶ）。
//   ・すでに差し込んであるループには、重ねて差し込まない。
// ══════════════════════════════════════════════════════════════
(function () {
  const LIMIT_MS = 3000;
  // 書き出しHTMLやプレビューのコードの先頭に置く補助関数（文字列）
  const PRELUDE = `
var __modLp = (function () {
  var epoch = 0, sites = {};
  var tick = function () { epoch++; };
  var later = typeof queueMicrotask === 'function' ? queueMicrotask : function (f) { Promise.resolve().then(f); };
  return function (id, v) {
    var s = sites[id] || (sites[id] = { e: -1, n: 0, t: 0 });
    if (s.e !== epoch) { s.e = epoch; s.n = 0; s.t = performance.now(); later(tick); }
    else if ((++s.n & 4095) === 0 && performance.now() - s.t > ${LIMIT_MS}) {
      s.e = -1;
      throw new Error('MODのブロックのループが ${LIMIT_MS / 1000} 秒以上続いたため止めました');
    }
    return v;
  };
})();`;

  const KW_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
  const isIdStart = c => /[A-Za-z_$]/.test(c) || c > '\u007f';
  const isIdPart = c => /[A-Za-z0-9_$]/.test(c) || c > '\u007f';
  let counter = 0;

  // src[i] から始まる文字列／テンプレート／コメント／正規表現を読み飛ばして、次の位置を返す。なければ -1
  function skipLiteral(src, i, regexOk) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); return e < 0 ? NaN : e + 2; }
    if (c === '"' || c === "'") {
      for (let j = i + 1; j < src.length; j++) { if (src[j] === '\\') j++; else if (src[j] === c) return j + 1; else if (src[j] === '\n') return NaN; }
      return NaN;
    }
    if (c === '`') return skipTemplate(src, i);
    if (c === '/' && regexOk) {
      let inClass = false;
      for (let j = i + 1; j < src.length; j++) {
        const d = src[j];
        if (d === '\\') j++; else if (d === '\n') return NaN;
        else if (d === '[') inClass = true; else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) { let k = j + 1; while (k < src.length && /[A-Za-z]/.test(src[k])) k++; return k; }
      }
      return NaN;
    }
    return -1;
  }
  function skipTemplate(src, i) {
    for (let j = i + 1; j < src.length; j++) {
      const d = src[j];
      if (d === '\\') j++;
      else if (d === '`') return j + 1;
      else if (d === '$' && src[j + 1] === '{') { const e = matchBrace(src, j + 1); if (isNaN(e)) return NaN; j = e - 1; }
    }
    return NaN;
  }
  // src[i] が開き括弧のとき、対応する閉じ括弧の「次」の位置。文字列などは読み飛ばす
  function matchBrace(src, i) {
    const open = src[i], close = open === '(' ? ')' : open === '{' ? '}' : ']';
    let depth = 0, prev = '(';   // 直前の意味のある文字（正規表現かどうかの判定用）
    for (let j = i; j < src.length; j++) {
      const c = src[j];
      const skipped = skipLiteral(src, j, /[(,=:[!&|?{};+\-*%<>~^]/.test(prev));
      if (isNaN(skipped)) return NaN;
      if (skipped >= 0) { if (src[j] === '/' && src[j + 1] !== '/' && src[j + 1] !== '*') prev = 'a'; else if (src[j] !== '/') prev = 'a'; j = skipped - 1; continue; }
      if (c === '(' || c === '{' || c === '[') depth++;
      else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return c === close ? j + 1 : NaN; }
      if (!/\s/.test(c)) prev = c;
    }
    return NaN;
  }
  // ヘッダーを最上位の ; で分ける（for用）。文字列などの中の ; は数えない
  function splitTop(src) {
    const parts = []; let depth = 0, start = 0, prev = '(';
    for (let j = 0; j < src.length; j++) {
      const skipped = skipLiteral(src, j, /[(,=:[!&|?{};+\-*%<>~^]/.test(prev));
      if (isNaN(skipped)) return null;
      if (skipped >= 0) { prev = 'a'; j = skipped - 1; continue; }
      const c = src[j];
      if (c === '(' || c === '{' || c === '[') depth++;
      else if (c === ')' || c === '}' || c === ']') depth--;
      else if (c === ';' && depth === 0) { parts.push(src.slice(start, j)); start = j + 1; }
      if (!/\s/.test(c)) prev = c;
    }
    parts.push(src.slice(start));
    return parts;
  }

  function instrument(src) {
    src = String(src);
    if (!/\b(while|for)\b/.test(src)) return { code: src, count: 0, ok: true };
    let out = '', i = 0, count = 0, prevTok = '', prevSig = '';
    try {
      while (i < src.length) {
        const c = src[i];
        const regexOk = prevSig === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prevSig) || KW_BEFORE_REGEX.has(prevTok);
        const skipped = skipLiteral(src, i, regexOk);
        if (isNaN(skipped)) return { code: src, count: 0, ok: false };
        if (skipped >= 0) { out += src.slice(i, skipped); if (!(src[i] === '/' && (src[i + 1] === '/' || src[i + 1] === '*'))) { prevSig = 'a'; prevTok = ''; } i = skipped; continue; }
        if (isIdStart(c)) {
          let j = i + 1; while (j < src.length && isIdPart(src[j])) j++;
          const word = src.slice(i, j);
          const isProp = prevSig === '.';
          if ((word === 'while' || word === 'for') && !isProp) {
            let k = j; while (k < src.length && /\s/.test(src[k])) k++;
            if (src[k] === '(') {
              const end = matchBrace(src, k);
              if (isNaN(end)) return { code: src, count: 0, ok: false };
              const inner = src.slice(k + 1, end - 1), id = 'L' + (++counter);
              if (inner.includes('__modLp(')) { out += src.slice(i, end); }
              else if (word === 'while') { out += 'while (__modLp(' + JSON.stringify(id) + ', (' + inner + ')))'; count++; }
              else {
                const parts = splitTop(inner);
                if (parts && parts.length === 3) { out += 'for (' + parts[0] + '; __modLp(' + JSON.stringify(id) + ', ' + (parts[1].trim() ? '(' + parts[1] + ')' : 'true') + '); ' + parts[2] + ')'; count++; }
                else out += src.slice(i, end);
              }
              i = end; prevSig = ')'; prevTok = ''; continue;
            }
          }
          out += word; i = j; prevTok = word; prevSig = word[word.length - 1]; continue;
        }
        out += c; i++;
        if (!/\s/.test(c)) { prevSig = c; prevTok = ''; }
      }
    } catch (e) { return { code: src, count: 0, ok: false }; }
    return { code: out, count, ok: true };
  }

  window.mlcModLoopGuard = { instrument, PRELUDE, LIMIT_MS };
})();
