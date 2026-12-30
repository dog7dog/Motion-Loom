// ══════════════════════════════════════════════════════════════
// MOD API: コーディングブロックの拡張（AnimationApp.blocks）
//   MOD が独自のカテゴリ・ブロック（動作／値／条件／イベント）と、そのJS生成を登録できます。
//   既存の registerTriggerBlock / registerActionBlock（既存の動きの組み合わせ）は変更しません。
//
//   ・生成コードは書き出したHTMLの中でも動くので、MOD本体（window.AnimationApp）には依存できません。
//     必要な補助関数は runtime に文字列で渡します（そのMODのブロックを使った作品にだけ同梱されます）。
//   ・生成コードは、書き出す前に構文チェックします。壊れていたらそのブロックだけ止め、警告を出します。
//   ・動作ブロックの中身は try/catch で包みます（1つの失敗でルール全体が止まらないように）。
//   ・MODが入っていない環境で開いても、ブロックは捨てずに「未導入」の印で保持し、MODが戻れば復元します。
//   ・MOD間の連携: 値ブロックの output / 入力の check に、共通の型名（例 "mod_a:Vector"）を使えば、
//     別のMODのブロックにつなげられます。list() / get() / onRegister() で他のMODのブロックを調べられます。
// ══════════════════════════════════════════════════════════════
(function () {
  const BLOCKS = {};       // type -> spec
  const CATEGORIES = {};   // id -> { id, name, colour, order, modId }
  const RUNTIMES = {};     // modId -> string[]
  const hooks = new Set();
  let problems = [];       // 直近のコード生成で見つかった問題
  const SYNTAX = { action: 'stmt', event: 'stmt', value: 'expr', condition: 'expr' };

  const log = (modId, level, ...a) => {
    if (window.AnimationApp && window.AnimationApp._modLog) window.AnimationApp._modLog(modId, level, a.join(' '));
    else (level === 'error' ? console.error : console.warn)('[MOD blocks]', modId || '', ...a);
  };
  const guarded = (modId, fn, fallback) => {
    try { return fn(); }
    catch (err) {
      if (window.AnimationApp && window.AnimationApp._modError) window.AnimationApp._modError(modId, err, 'blocks');
      else console.error('[MOD blocks]', err);
      return fallback;
    }
  };
  const syntaxOk = (kind, code) => {
    try {
      // eslint-disable-next-line no-new-func
      if (kind === 'expr') new Function('return (' + code + '\n);');
      else new Function('return (async function () {\n' + code + '\n});');
      return true;
    } catch (e) { return e.message || String(e); }
  };
  // 終わらないループで画面が固まらないよう、MODが作ったコードの while / for に見張りを差し込む（loop_guard.js）。
  // 差し込めない（解析できない）ときや、差し込んだら構文エラーになるときは、元のコードのまま使う
  const guardLoops = (kind, code, modId, where) => {
    const lg = window.mlcModLoopGuard;
    if (!lg || typeof code !== 'string') return code;
    const r = lg.instrument(code);
    if (!r.ok) { log(modId, 'warn', where + ': ループの保護を付けられませんでした（コードを解析できません）'); return code; }
    if (!r.count) return code;
    if (syntaxOk(kind, r.code) !== true) { log(modId, 'warn', where + ': ループの保護を付けられませんでした'); return code; }
    return r.code;
  };
  const defaultFor = out => {
    const o = Array.isArray(out) ? out[0] : out;
    return o === 'Boolean' ? 'false' : o === 'String' ? '""' : o === 'Number' ? '0' : 'null';
  };

  // ── カテゴリ ─────────────────────────────────────────────
  function registerCategory(id, spec, modId) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_.:-]+$/.test(id)) { log(modId, 'warn', 'registerCategory: id が不正です: ' + id); return false; }
    if (CATEGORIES[id]) { log(modId, 'warn', 'registerCategory: 既に使われている id です: ' + id); return false; }
    const s = spec || {};
    CATEGORIES[id] = { id, name: String(s.name || id), colour: Number.isFinite(Number(s.colour)) ? Number(s.colour) : 260, order: Number(s.order) || 0, modId: modId || null };
    refresh();
    return true;
  }
  function ensureDefaultCategory(modId) {
    const id = 'mod:' + (modId || 'misc');
    if (!CATEGORIES[id]) CATEGORIES[id] = { id, name: modId ? 'MOD: ' + modId : 'MOD', colour: 260, order: 100, modId: modId || null };
    return id;
  }

  // ── ブロック ─────────────────────────────────────────────
  function register(type, spec, modId) {
    const where = 'blocks.register(' + type + ')';
    if (typeof type !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(type)) { log(modId, 'warn', where + ': type は英数字と _ で、英字から始めてください'); return false; }
    const taken = BLOCKS[type]
      || (typeof MLC_TRIGGER_BLOCKS !== 'undefined' && (MLC_TRIGGER_BLOCKS[type] || MLC_ACTION_BLOCKS[type] || MLC_FLOW_BLOCKS[type] || MLC_VALUE_BLOCKS[type]))
      || (typeof Blockly !== 'undefined' && Blockly.Blocks && Blockly.Blocks[type]);
    if (taken) { log(modId, 'warn', where + ': 既に使われている type です（MOD間で重ならない名前にしてください。例: "mod_<MOD名>_..."）'); return false; }
    if (!spec || !SYNTAX[spec.kind]) { log(modId, 'warn', where + ': kind は action / value / condition / event のいずれかです'); return false; }
    if (!Array.isArray(spec.parts) || !spec.parts.length) { log(modId, 'warn', where + ': parts（ブロックの見た目）が必要です'); return false; }
    const gen = spec.kind === 'event' ? spec.wrap : spec.code;
    if (typeof gen !== 'function') { log(modId, 'warn', where + ': ' + (spec.kind === 'event' ? 'wrap(ctx)' : 'code(ctx)') + ' が必要です'); return false; }
    if (spec.category && !CATEGORIES[spec.category]) { log(modId, 'warn', where + ': 未登録のカテゴリです: ' + spec.category + '（先に registerCategory してください）'); return false; }
    if (spec.runtime != null) { if (!addRuntime(spec.runtime, modId)) return false; }

    const s = {
      ...spec, type, modId: modId || null,
      output: spec.kind === 'condition' ? 'Boolean' : (spec.output === undefined ? null : spec.output),
      category: spec.kind === 'event' ? null : (spec.category || ensureDefaultCategory(modId))
    };
    BLOCKS[type] = s;
    if (s.kind === 'event' && typeof MLC_TRIGGER_BLOCKS !== 'undefined') {
      // イベント（帽子）ブロックはトリガーとして扱い、トリガーのカテゴリに並ぶ
      MLC_TRIGGER_BLOCKS[type] = {
        trigger: 'load', toggleMode: 'once', noElement: true, imperative: true, parts: s.parts, tooltip: s.tooltip,
        modDefine: t => defineBlock(t, s),
        modWrap: (top, body) => wrapEvent(s, top, body)
      };
    }
    if (typeof Blockly !== 'undefined') defineBlock(type, s);
    refresh();
    hooks.forEach(fn => { try { fn({ type, modId: s.modId, kind: s.kind }); } catch (e) { console.error(e); } });
    return true;
  }

  function addRuntime(code, modId) {
    if (typeof code !== 'string') { log(modId, 'warn', 'runtime は文字列で指定してください'); return false; }
    const ok = syntaxOk('stmt', code);
    if (ok !== true) { log(modId, 'error', 'runtime に構文エラーがあります: ' + ok); return false; }
    code = guardLoops('stmt', code, modId, 'runtime');
    const key = modId || '';
    (RUNTIMES[key] = RUNTIMES[key] || []);
    if (!RUNTIMES[key].includes(code)) RUNTIMES[key].push(code);
    return true;
  }

  // ── Blockly 側の定義 ─────────────────────────────────────
  function buildParts(block, parts) {
    let group = [];
    const flush = input => { if (group.length) { _mlcAppendParts(block, input, group); group = []; } };
    for (const p of parts) {
      if (p && typeof p === 'object' && p.value) {
        const input = block.appendValueInput(p.value);
        if (p.check) input.setCheck(p.check);
        flush(input);
        if (p.label) input.appendField(p.label);
      } else if (p && typeof p === 'object' && p.statement) {
        const input = block.appendStatementInput(p.statement);
        flush(input);
        if (p.label) input.appendField(p.label);
      } else if (p && typeof p === 'object' && p.checkbox) {
        group.push({ __checkbox: p });
      } else group.push(p);
    }
    if (group.length) flush(block.appendDummyInput());
  }

  function defineBlock(type, s) {
    Blockly.Blocks[type] = {
      init: function () {
        buildParts(this, s.parts);
        this.setInputsInline(true);
        if (s.kind === 'action') { this.setPreviousStatement(true, null); this.setNextStatement(true, null); }
        else if (s.kind === 'event') { this.setNextStatement(true, null); }
        else this.setOutput(true, s.output);
        const hue = s.colour != null ? Number(s.colour) : (s.category && CATEGORIES[s.category] ? CATEGORIES[s.category].colour : (s.kind === 'event' ? 45 : 260));
        this.setColour(hue);
        this.setTooltip(s.tooltip || '');
      }
    };
  }

  function defineAll() {
    if (typeof Blockly === 'undefined') return;
    Object.entries(BLOCKS).forEach(([type, s]) => { if (!Blockly.Blocks[type]) defineBlock(type, s); });
    // MODが入っていないときの「印」。元のブロックの中身を保持して、保存し直しても失われない
    const missing = (name, kind) => {
      if (Blockly.Blocks[name]) return;
      Blockly.Blocks[name] = {
        init: function () {
          this.appendDummyInput().appendField('（MODが入っていません）').appendField(new Blockly.FieldLabelSerializable(''), 'WAM_MISSING');
          if (kind === 'stmt') { this.setPreviousStatement(true, null); this.setNextStatement(true, null); }
          else this.setOutput(true, null);
          this.setColour(0);
          this.setTooltip('このブロックを作ったMODが入っていないため、動きません。MODを入れ直すと元に戻ります（作品のデータは保持されています）。');
        },
        saveExtraState: function () { return this.wamOrig ? { orig: this.wamOrig } : undefined; },
        loadExtraState: function (st) {
          this.wamOrig = st && st.orig;
          const f = this.getField('WAM_MISSING');
          if (f && this.wamOrig) f.setValue(String(this.wamOrig.type));
        }
      };
    };
    missing('mlc_mod_missing', 'stmt');
    missing('mlc_mod_missing_value', 'value');
  }

  // ── 保存データの読み込み前処理: 未導入のブロックを印に置き換え／導入済みなら元に戻す ──
  const STMT_INPUT = /^(DO\d*|ELSE|STACK|SUBSTACK\d*|STATEMENTS|BODY)$/;
  function isStatementInput(parentType, name) {
    const s = BLOCKS[parentType];
    if (s) return s.parts.some(p => p && p.statement === name);
    return STMT_INPUT.test(name);
  }
  function prepareState(state) {
    if (!state || typeof state !== 'object' || typeof Blockly === 'undefined') return state;
    const copy = JSON.parse(JSON.stringify(state));
    const known = t => !!Blockly.Blocks[t];
    const fix = (b, asStmt) => {
      if (!b || typeof b !== 'object') return b;
      if ((b.type === 'mlc_mod_missing' || b.type === 'mlc_mod_missing_value') && b.extraState && b.extraState.orig && known(b.extraState.orig.type)) {
        const orig = JSON.parse(JSON.stringify(b.extraState.orig));
        if (b.next) orig.next = b.next;
        if (b.x != null) { orig.x = b.x; orig.y = b.y; }
        if (b.id) orig.id = b.id;
        b = orig;
      } else if (!known(b.type)) {
        const { next, x, y, id, ...rest } = b;
        const ph = { type: asStmt ? 'mlc_mod_missing' : 'mlc_mod_missing_value', extraState: { orig: rest } };
        if (id) ph.id = id; if (x != null) { ph.x = x; ph.y = y; } if (next) ph.next = next;
        b = ph;
      } else {
        for (const [name, inp] of Object.entries(b.inputs || {})) {
          if (!inp) continue;
          const st = isStatementInput(b.type, name);
          if (inp.block) inp.block = fix(inp.block, st);
          if (inp.shadow) inp.shadow = fix(inp.shadow, st);
        }
      }
      if (b.next && b.next.block && b.type !== 'mlc_mod_missing_value') b.next.block = fix(b.next.block, true);
      return b;
    };
    const top = copy.blocks && copy.blocks.blocks;
    if (Array.isArray(top)) copy.blocks.blocks = top.map(b => fix(b, true));
    return copy;
  }

  // ── JS生成 ───────────────────────────────────────────────
  function makeCtx(block, generator, gen, extra) {
    const order = gen.ORDER_NONE != null ? gen.ORDER_NONE : 99;
    return {
      block, id: block.id,
      field: n => block.getFieldValue(n),
      number: n => Number(block.getFieldValue(n)) || 0,
      checked: n => block.getFieldValue(n) === 'TRUE',
      value: (n, def) => { const c = generator.valueToCode(block, n, order); return c ? '(' + c + ')' : (def === undefined ? 'null' : String(def)); },
      statements: n => generator.statementToCode(block, n),
      selector: n => (typeof interactionTargetSelector === 'function' ? interactionTargetSelector(block.getFieldValue(n)) : ''),
      json: v => JSON.stringify(v),
      ...(extra || {})
    };
  }
  function report(type, s, msg) {
    problems.push({ type, modId: s.modId, message: msg });
    log(s.modId, 'error', 'ブロック ' + type + ': ' + msg);
  }

  function registerGenerators(put, gen) {
    ['mlc_mod_missing', 'mlc_mod_missing_value'].forEach(t => put(t, t.endsWith('value') ? () => ['null', gen.ORDER_ATOMIC ?? 0] : () => ''));
    Object.entries(BLOCKS).forEach(([type, s]) => {
      if (s.kind === 'event') { put(type, () => ''); return; }
      if (s.kind === 'action') {
        put(type, function (block, generator) {
          let code = guarded(s.modId, () => String(s.code(makeCtx(block, generator || gen, gen)) || ''), null);
          if (code === null) return '/* MODブロックでエラー: ' + type + ' */\n';
          const ok = syntaxOk('stmt', code);
          if (ok === true) code = guardLoops('stmt', code, s.modId, type);
          if (ok !== true) { report(type, s, '生成コードに構文エラーがあります（' + ok + '）'); return '/* MODブロックの構文エラーのため停止: ' + type + ' */\n'; }
          return 'try {\n' + code.replace(/^/gm, '  ') + '\n} catch (e) { console.error(' + JSON.stringify('[MODブロック ' + type + ']') + ', e); }\n';
        });
      } else {
        put(type, function (block, generator) {
          const dflt = defaultFor(s.output);
          let expr = guarded(s.modId, () => String(s.code(makeCtx(block, generator || gen, gen))), null);
          if (expr === null) return [dflt, gen.ORDER_ATOMIC ?? 0];
          const ok = syntaxOk('expr', expr);
          if (ok === true) expr = guardLoops('expr', expr, s.modId, type);
          if (ok !== true) { report(type, s, '生成した式に構文エラーがあります（' + ok + '）'); return [dflt, gen.ORDER_ATOMIC ?? 0]; }
          return ['(function () { try { return (' + expr + '); } catch (e) { console.error(' + JSON.stringify('[MODブロック ' + type + ']') + ', e); return ' + dflt + '; } })()', gen.ORDER_FUNCTION_CALL ?? gen.ORDER_ATOMIC ?? 0];
        });
      }
    });
  }

  function wrapEvent(s, top, body) {
    const gen = typeof _mlcJsGen === 'function' ? _mlcJsGen() : null;
    const ctx = makeCtx(top, gen, gen, { body });
    let code = guarded(s.modId, () => String(s.wrap(ctx) || ''), null);
    if (code === null) return '/* MODイベントブロックでエラー: ' + top.type + ' */\n';
    const ok = syntaxOk('stmt', code);
    if (ok === true) code = guardLoops('stmt', code, s.modId, top.type);
    if (ok !== true) { report(top.type, s, '生成コードに構文エラーがあります（' + ok + '）'); return '/* MODイベントブロックの構文エラーのため停止: ' + top.type + ' */\n'; }
    return code + '\n';
  }

  // 使われているMODブロックの補助コード（書き出しにも入る）
  function runtimeFor(ws) {
    if (!ws) return '';
    const used = new Set();
    ws.getAllBlocks(false).forEach(b => { const s = BLOCKS[b.type]; if (s) used.add(s.modId || ''); });
    const out = [];
    used.forEach(id => (RUNTIMES[id] || []).forEach(c => out.push(c)));
    // ループの見張り役（loop_guard.js）は、MODブロックを使った作品にだけ同梱する
    const prelude = used.size && window.mlcModLoopGuard ? window.mlcModLoopGuard.PRELUDE + '\n' : '';
    return out.length || prelude ? '\n// ── MODブロックの補助コード ──\n' + prelude + out.join('\n') : '';
  }

  // ── コーディングタブの警告 ───────────────────────────────
  function findProblems(ws) {
    const list = problems.map(p => '⚠ MODブロック「' + p.type + '」: ' + p.message).map(m => ({ message: m.replace(/^⚠ /, '') }));
    if (ws) ws.getAllBlocks(false).forEach(b => {
      if (b.type === 'mlc_mod_missing' || b.type === 'mlc_mod_missing_value') {
        const t = b.wamOrig && b.wamOrig.type;
        list.push({ message: 'MODが入っていないため、ブロック「' + t + '」は動きません（MODを入れ直すと元に戻ります）' });
      }
    });
    return list;
  }

  // ── ツールボックス ───────────────────────────────────────
  function toolboxCategories() {
    const byCat = {};
    Object.entries(BLOCKS).forEach(([type, s]) => { if (s.kind !== 'event') (byCat[s.category] = byCat[s.category] || []).push({ kind: 'block', type }); });
    return Object.values(CATEGORIES)
      .filter(c => byCat[c.id])
      .sort((a, b) => a.order - b.order)
      .map(c => ({ kind: 'category', name: c.name, colour: String(c.colour), contents: byCat[c.id] }));
  }
  function refresh() {
    if (typeof mlcBlocklyWorkspace !== 'undefined' && mlcBlocklyWorkspace && typeof mlcToolboxJson === 'function') {
      try { mlcBlocklyWorkspace.updateToolbox(mlcToolboxJson()); } catch (e) { console.warn('[MOD] ツールボックスの更新に失敗しました', e); }
    }
  }

  // ── 本体から使う入口 ─────────────────────────────────────
  window.mlcModBlocksDefineAll = defineAll;
  window.mlcModBlocksPrepareState = prepareState;
  window.mlcModBlocksRegisterGenerators = registerGenerators;
  window.mlcModBlocksRuntimeFor = runtimeFor;
  window.mlcModBlocksBeginCodegen = () => { problems = []; };
  window.mlcModBlocksToolbox = toolboxCategories;
  window.findModBlockProblems = findProblems;
  window.mlcModBlockTypes = () => Object.keys(BLOCKS);

  const api = {
    registerCategory: (id, spec) => registerCategory(id, spec, null),
    register: (type, spec) => register(type, spec, null),
    addRuntime: code => addRuntime(code, null),
    list(filter) {
      const f = filter || {};
      return Object.values(BLOCKS).filter(s => (!f.modId || s.modId === f.modId) && (!f.kind || s.kind === f.kind) && (!f.category || s.category === f.category))
        .map(s => ({ type: s.type, modId: s.modId, kind: s.kind, category: s.category, output: s.output }));
    },
    get(type) { const s = BLOCKS[type]; return s ? { type: s.type, modId: s.modId, kind: s.kind, category: s.category, output: s.output } : null; },
    listCategories: () => Object.values(CATEGORIES).map(c => ({ ...c })),
    onRegister(fn) { if (typeof fn !== 'function') return () => {}; hooks.add(fn); return () => hooks.delete(fn); }
  };
  // 権限・名前空間の層（guard）が、MODごとに modId を束ねた版を作るための内部入口
  api._bind = modId => ({
    registerCategory: (id, spec) => registerCategory(id, spec, modId),
    register: (type, spec) => register(type, spec, modId),
    addRuntime: code => addRuntime(code, modId)
  });

  const app = (window.AnimationApp = window.AnimationApp || {});
  app.blocks = api;
})();
