// ══════════════════════════════════════════════════════════════
// 製品バージョンの一元管理（ここだけを書き換える）
//   製品版の表記以外は、別物として扱うこと（置換しない）:
//     ・.mlc のファイル形式バージョン / schemaVersion … AppCore/io/project.js（互換性のため）
//     ・.mlc の app: 'Magic Paint' … 旧ファイルとの互換のための内部識別子
//     ・MOD API のバージョン … AppCore/mod/api.js
//     ・外部ライブラリ（GSAP / Blockly / Monaco / JSZip）のバージョン
// ══════════════════════════════════════════════════════════════
const WAM_PRODUCT = {
  name: 'WEBAnimationMaker',
  version: '1.0.0-rc.4',      // 現在のリリース候補
  finalVersion: '1.0.0',      // 正式公開予定（最終確認後に version を書き換える）
  releaseNotes: 'CHANGELOG.md'
};
window.WAM_PRODUCT = WAM_PRODUCT;
document.title = WAM_PRODUCT.name;
