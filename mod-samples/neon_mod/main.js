// ══════════════════════════════════════════════════════════════
// ネオンMOD
//   コーディングタブ（Blockly）に、ネオンサイン風の演出ブロックを
//   4つ追加するサンプルMOD。
//   registerTriggerBlock / registerActionBlock の使い方見本を兼ねる。
//
//   新しいCSSの仕組みは一切足さず、既存のアクション（点滅・影・濃さ）を
//   組み合わせているだけ。だからツールボックス表示・CSS/JS生成・
//   コーディングタブの警告チェックは、何もしなくてもそのまま効く。
// ══════════════════════════════════════════════════════════════
(function () {
  const api = window.AnimationApp;
  if (!api) return;

  api.registerMod({
    id: "neon_mod",
    name: "ネオンMOD",
    version: "1.0.0",
    description: "ネオンサイン風の点滅・出現・退場ブロックを追加します。"
  });

  // ── ① 点滅（ずっと動く）────────────────────────────────────
  //   本物のネオン管がジジッと明滅するのを、濃さの点滅(blink)で表現。
  //   「くり返し」「ずらし」欄は category:'loop' の組み込み機能として
  //   ブロックに自動で付く（このMODでは何もしなくてよい）。
  api.registerActionBlock("mod_neon_flicker", {
    action: "blink",
    category: "loop",
    duration: 0.12,
    easing: "linear",
    parts: [{ el: "TARGET_EL" }, "をネオンのように点滅させる 暗いとき",
      { num: "TO", def: 0.15, min: 0, max: 1, step: 0.05 }],
    tooltip: "本物のネオン管のように、細かくチカチカ点滅させます。"
      + "「くり返し 1回」にすれば一度だけの明滅にもできます。",
    toParams: block => ({ to: Number(block.getFieldValue("TO")) })
  });

  // ── ② ネオン点灯（出現）─────────────────────────────────────
  //   影(glow)を0→最大まで足しながらフェードインさせる。
  //   出現/退場カテゴリは複数アクションを同時にかけられるので、
  //   toActions() で「光る」と「濃くなる」をまとめて返す。
  api.registerActionBlock("mod_neon_on", {
    action: "glow",
    category: "entrance",
    duration: 1.2,
    easing: "ease-out",
    parts: [{ el: "TARGET_EL" }, "をネオンサインのように点灯させる"],
    tooltip: "光がじわっと灯りながら現れます。行き先の目印は不要です。",
    toActions: () => ([
      { type: "glow", params: { to: 22, from: { to: 0 } } },
      { type: "fade", params: { to: 1, from: { to: 0 } } }
    ])
  });

  // ── ③ ネオン消灯（退場）─────────────────────────────────────
  //   ①②と対になる、電源を落とすような退場演出。
  api.registerActionBlock("mod_neon_off", {
    action: "glow",
    category: "exit",
    duration: 0.6,
    easing: "ease-in",
    parts: [{ el: "TARGET_EL" }, "のネオンを消す"],
    tooltip: "光が消えながら見えなくなります。",
    toActions: () => ([
      { type: "glow", params: { to: 0 } },
      { type: "fade", params: { to: 0 } }
    ])
  });

  // ── ④ スペースキーで点灯/消灯（トリガー）───────────────────
  //   既存の「キーが押されたとき」はキーを選ぶ作りだが、
  //   このMODではスペースキー固定のプリセットにして手数を減らしている。
  //   trigger自体は組み込みの 'key' をそのまま使うので、
  //   toTriggerParams() で params.key を決めるだけでよい。
  api.registerTriggerBlock("mod_neon_when_space", {
    trigger: "key",
    toggleMode: "toggle",
    noElement: true,
    parts: ["スペースキーでネオンを点滅"],
    tooltip: "スペースキーを押すたびに、下につないだ演出のON/OFFが切り替わります。",
    toTriggerParams: () => ({ key: " " })
  });

  api.toast?.("ti-bulb", "ネオンMOD: コーディングタブに4つブロックを追加しました");
})();
