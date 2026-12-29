# RC2 進捗管理（作業再開用）

## 復元ポイント
- tag `pre-v1-head` / ref `refs/backup/pre-v1-snapshot`（前回開始時）
- tag `pre-rc2-head` / ref `refs/backup/pre-rc2-snapshot`（今回開始時の追跡ファイル変更）
- 未追跡ファイル込みの全体: scratchpad の `pre-rc2-worktree.tgz`（セッション内のみ）

## 基準（作業開始時）: 自動テスト 3エンジン 33/33、Chromium perf: 100/500/1000 = mirror 3/7/10ms
## 実機: Chrome・Firefox・Safari あり、Edge なし

| Phase | 状態 | メモ |
|---|---|---|
| 1 実機ブラウザ | 完了(実Chrome 5サイズ×13画面=70/70, 実Firefox初期表示のみ, Safari=利用者の目視でOK, Edge無し)。ヘルプ/状態がはみ出す不具合を修正 | |
| 2 実MOD | 完了(neon_mod.zip+git履歴の旧MOD7種, 有効/無効, テスト) | |
| 3 AIフリーズ | 完了(Worker試走+監視+復旧+テスト) | |
| 4 互換性 | 完了(tests/compat.mjs; 旧形式interactions保持を修正) 3エンジン結果は docs/COMPATIBILITY_REPORT.md | |
| 5 モーダル | 完了 | |
| 6 ツールチップ | 完了 | |
| 7 ドキュメント | 完了(QUICKSTART/USER_MANUAL/KNOWN_ISSUES/各レポート) | |
| 8 スクリーンショット | 完了(docs/images 8枚) |
| 9 バージョン | 完了(CHANGELOG含む) |
| 10 サンプル+15 | 完了(25作品, 検索/絞込, 遅延読込, テスト更新) | |
| 11 高速化 | 完了(測定のみ。ボトルネック無し→最適化なし。samples.js 遅延化) tests/perf.mjs | |
| 12 最終テスト | 完了: 37項目×3エンジン全合格 | |
