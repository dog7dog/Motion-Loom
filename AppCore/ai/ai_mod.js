// ══════════════════════════════════════════════════════════════
// AIが作ったMODを、隔離（サンドボックス）して・必要最小限の権限で入れる
//
//   1. aiAnalyzeMod(code): コードを調べて、
//        ・隔離して動かせるか（画面・通信・ctx などに触れていないか、隔離で使えるAPIだけか）
//        ・使っているAPIから、必要な権限（permissions）の最小の組
//        ・await 忘れの疑い（隔離のMODでは、APIの戻り値はすべて Promise）
//      を出す。これは「入れ方を選ぶための目安」で、安全を守るのは本体の隔離と権限の検査。
//      見落としがあっても、隔離された場所・権限の外のことは実行時に止まる。
//   2. aiWatchMod(id): 入れた直後に少し待ち、MODが出したエラーを集める（AIに直してもらうため）
// ══════════════════════════════════════════════════════════════

// コメントと文字列の中身を消す（その中の document や api. を、使用と誤認しないため）
function _aiStripCode(code) {
  return String(code || '').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, m => (m[0] === '/' ? ' ' : m[0] + m[0]));
}

const _AI_MOD_NAMESPACES = new Set(['physics', 'data', 'settings', 'dialog', 'scene', 'blocks', 'tabs', 'libraries']);
// 隔離のMODでは使えないグローバル（ブラウザの画面・通信・保存・Canvasコード用の変数）
const _AI_SANDBOX_BANNED = [
  [/\bdocument\b/, 'document（画面への直接アクセス）'],
  [/\bwindow\s*\.\s*(?!AnimationApp\b)[A-Za-z_]/, 'window の機能'],
  [/\bwindow\s*\[/, 'window の機能'],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts)\b/, '外部との通信'],
  [/\b(localStorage|sessionStorage|indexedDB)\b/, 'ブラウザの保存領域（作品への保存は api.data を使います）'],
  [/\beval\s*\(|\bnew\s+Function\b/, 'eval / new Function'],
  [/\b(ctx|canvas)\s*\./, 'ctx / canvas（キャンバスに描くコード用の変数）'],
  [/\brequestAnimationFrame\b/, 'requestAnimationFrame'],
  [/\b(alert|confirm|prompt)\s*\(/, 'alert / confirm / prompt（api.dialog を使います）']
];
// 戻り値が Promise になる（await が要る）API。名前はこの形で呼ぶもの
const _AI_AWAIT_APIS = 'getSelected|getSceneSnapshot|getLayers|getObjectsByLayer|getObjectsByEngine|isLayerVisible|isLayerLocked|addShape|addObject|createLayer|getBounds|getCenter'
  + '|scene\\s*\\.\\s*(?:find|get|getGroupMembers|getSelection|add|duplicate|group)|data\\s*\\.\\s*get|settings\\s*\\.\\s*get|physics\\s*\\.\\s*(?:getBody|getBodies|get\\w*)|dialog\\s*\\.\\s*\\w+';

// 戻り値: { sandboxable, reasons[], perms[], paths[], awaitWarnings[] }
function aiAnalyzeMod(code) {
  const src = _aiStripCode(code);
  const reasons = [], paths = new Set(), awaitWarnings = [];
  const guard = window.mlcModGuard, sb = window.mlcModSandbox;

  // api の別名（const api = window.AnimationApp; など）
  const aliases = new Set(['api', 'AnimationApp']);
  const aliasRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:window\s*\.\s*)?AnimationApp\b(?!\s*[.\[(])/g;
  let m;
  while ((m = aliasRe.exec(src))) aliases.add(m[1]);
  const A = '(?:(?:window\\s*\\.\\s*)?AnimationApp|' + [...aliases].filter(a => a !== 'AnimationApp').map(a => a.replace(/\$/g, '\\$')).join('|') + ')';

  if (new RegExp('\\b' + A + '\\s*\\[').test(src)) reasons.push('api を ["名前"] の形で使っているため、使うAPIを特定できません');
  if (new RegExp('\\b(?:const|let|var)\\s*\\{[^}]*\\}\\s*=\\s*' + A + '\\b').test(src)) reasons.push('api を分割代入しているため、使うAPIを特定できません');
  if (new RegExp('\\b(?:const|let|var)\\s*\\{[^}]*\\}\\s*=\\s*' + A + '\\s*\\.\\s*(?:' + [..._AI_MOD_NAMESPACES].join('|') + ')\\b').test(src)) reasons.push('api の名前空間を分割代入しているため、使うAPIを特定できません');

  const useRe = new RegExp('\\b' + A + '\\s*\\.\\s*([A-Za-z_]\\w*)(?:\\s*\\.\\s*([A-Za-z_]\\w*))?', 'g');
  while ((m = useRe.exec(src))) {
    const a = m[1], b = m[2];
    if (_AI_MOD_NAMESPACES.has(a)) {
      if (b) paths.add(a + '.' + b);
      else reasons.push('api.' + a + ' をそのまま変数に入れているため、使うAPIを特定できません');
    } else paths.add(a);
  }

  const perms = new Set();
  for (const p of paths) {
    if (sb && !sb.supports(p)) { reasons.push('api.' + p + ' は隔離したMODでは使えません（画面への追加・ブロック・独自の図形やツール・外部ライブラリなど）'); continue; }
    if (guard) guard.permsForPath(p).forEach(x => perms.add(x));
  }
  perms.delete('network');

  for (const [re, label] of _AI_SANDBOX_BANNED) if (re.test(src)) reasons.push(label + ' を使っています');

  // await の付け忘れ（疑い）
  const awRe = new RegExp('(?:[=:(,]|\\breturn)\\s*(?!await\\b)' + A + '\\s*\\.\\s*(?:' + _AI_AWAIT_APIS + ')\\s*\\(', 'g');
  while ((m = awRe.exec(src))) {
    const call = m[0].replace(/^[=:(,]\s*|^return\s*/, '').replace(/\s+/g, '').replace(/\($/, '()');
    if (!awaitWarnings.includes(call)) awaitWarnings.push(call);
  }
  const chainRe = new RegExp('(?<!await\\s)\\b' + A + '\\s*\\.\\s*(?:getSelected|getSceneSnapshot|getLayers|scene\\s*\\.\\s*(?:find|get))\\s*\\([^()]*\\)\\s*(?:\\.|\\[)', 'g');
  while ((m = chainRe.exec(src))) {
    const call = m[0].replace(/\s+/g, '').replace(/[.\[]$/, '');
    if (!awaitWarnings.includes(call)) awaitWarnings.push(call);
  }

  return {
    sandboxable: reasons.length === 0,
    reasons: [...new Set(reasons)],
    perms: [...perms].sort(),
    paths: [...paths].sort(),
    awaitWarnings: awaitWarnings.slice(0, 5)
  };
}

// 入れた直後に待って、MODが出したエラーを集める。戻り値: ['…', …]
async function aiWatchMod(modId, ms) {
  await new Promise(r => setTimeout(r, ms == null ? 1500 : ms));
  const g = window.mlcModGuard, info = g && g.info(modId);
  if (!info) return [];
  const msgs = info.logs.filter(l => l.level === 'error').map(l => String(l.msg).slice(0, 300));
  if (info.suspended && info.reason) msgs.push('MODが停止しました: ' + info.reason);
  return [...new Set(msgs)].slice(0, 6);
}
