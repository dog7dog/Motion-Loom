// ══════════════════════════════════════════════════════════════
// AIの回答の自動チェックと、エラーをAIへ返して直してもらう仕組み
//
//   回答が届いた直後に、本体の中だけで次を調べる（AIへは送らない）:
//     ・作品の仕様(JSON): 存在しないブロック・図形の参照ミス・JSONの崩れなど（aiValidateScene）
//     ・JavaScript: 構文エラー（実行はしない）
//   問題があれば、その内容をAIへ自動で返して直してもらう（最大 AI_AUTOFIX_MAX 回）。
//   AIへの送信は料金がかかるため、設定の「自動で直してもらう」で切れる。
//   適用・MOD化のあとに出たエラーは、ボタン1つでAIへ返せる（aiLogFixOffer）。
// ══════════════════════════════════════════════════════════════
const AI_AUTOFIX_MAX = 2;
const AI_AUTOFIX_KEY = 'wamAiAutoFix';

function aiAutoFixEnabled() {
  try { return localStorage.getItem(AI_AUTOFIX_KEY) !== '0'; } catch (e) { return true; }
}
function aiSetAutoFix(on) {
  try { localStorage.setItem(AI_AUTOFIX_KEY, on ? '1' : '0'); } catch (e) { /* 保存できなくても動かす */ }
}

// 構文だけを調べる（コードは実行しない）。await をトップレベルに書いたコードも許すため、AsyncFunction で調べる
function aiSyntaxError(code) {
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    new AsyncFunction(code);   // 引数は付けない（MODは先頭で const api = … と書くため、引数と二重宣言になってしまう）
    return null;
  } catch (e) {
    return e && e.message ? String(e.message) : String(e);
  }
}

// 回答の中の問題を集める。戻り値: ['作品の仕様: …', 'JavaScript: …']
function aiCollectProblems(content) {
  const out = [];
  let blocks = [];
  try { blocks = AIClient.parseResponse(content).blocks; } catch (e) { return out; }
  for (const b of blocks) {
    if (b.lang === 'json' && typeof aiParseScene === 'function') {
      const spec = aiParseScene(b.code);
      if (spec) {
        const res = aiValidateScene(spec);
        res.errors.slice(0, 8).forEach(er => out.push('作品の仕様: ' + er));
      }
    } else if (/^(javascript|js)$/.test(b.lang)) {
      const er = aiSyntaxError(b.code);
      if (er) out.push('JavaScriptの構文エラー: ' + er);
    }
  }
  return out.slice(0, 10);
}

// AIへ返す文章
function aiFixPrompt(problems) {
  return '直前の回答に、次の問題がありました。問題を直した版を、同じ形式（コードやJSONは全体を1つのフェンスで）で返してください。'
    + '直せない・直す必要がないと考える場合は、その理由を短く答えてください。\n'
    + problems.map(p => '- ' + p).join('\n');
}

// ボタン1つで、問題をAIへ返して直してもらう（手動）
function aiAskFix(problems, lead) {
  const input = document.getElementById('ai-input');
  if (!input || typeof aiSend !== 'function') return;
  input.value = (lead ? lead + '\n' : '') + aiFixPrompt(problems);
  aiSend();
}

// 「この問題をAIに直してもらう」ボタン付きのメッセージをチャットに出す
function aiLogFixOffer(title, problems) {
  const log = document.getElementById('ai-log');
  if (!log) return;
  const el = document.createElement('div');
  el.className = 'ai-msg system ai-fix-offer';
  const txt = document.createElement('div');
  txt.style.whiteSpace = 'pre-wrap';
  txt.textContent = '⚠ ' + title + '\n' + problems.slice(0, 6).map(p => '・' + p).join('\n');
  el.appendChild(txt);
  const row = document.createElement('div');
  row.className = 'ai-code-btns';
  const b = document.createElement('button');
  b.className = 'ai-btn accent';
  b.innerHTML = '<i class="ti ti-wand"></i> AIに直してもらう';
  b.onclick = () => { b.disabled = true; aiAskFix(problems, title + '。'); };
  row.appendChild(b);
  el.appendChild(row);
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

// aiRunRequest から、回答を受けたあとに呼ぶ。自動で直してもらう場合は、AIへ送る文章を返す（なければ null）
function aiAutoFixNext(content, depth) {
  const problems = aiCollectProblems(content);
  if (!problems.length) return null;
  if (!aiAutoFixEnabled()) return null;   // 画面側（作品の仕様のボタンなど）で手動で直せる
  if (depth >= AI_AUTOFIX_MAX) {
    aiLogFixOffer('自動で直せるのは ' + AI_AUTOFIX_MAX + ' 回までです。まだ次の問題が残っています', problems);
    return null;
  }
  aiLogSystem('⚠ 回答に問題があったため、AIに自動で直してもらいます（' + (depth + 1) + '/' + AI_AUTOFIX_MAX + '回目）\n'
    + problems.slice(0, 5).map(p => '・' + p).join('\n'));
  return aiFixPrompt(problems);
}
