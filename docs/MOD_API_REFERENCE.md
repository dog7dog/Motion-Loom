# MOD API Reference

`window.AnimationApp` が Motion Loom の公開 API です。  
MOD の `main.js` 内で `const api = window.AnimationApp;` として参照します。

---

## registerMod(mod)

MOD をシステムに登録します。`main.js` の先頭で必ず呼んでください。

```js
api.registerMod({
  id: "my_mod",          // 必須。ユニークな識別子
  name: "My MOD",        // 表示名
  version: "1.0.0",
  description: "説明文"
});
```

---

## registerTool(tool)

右パネルにツールボタンを追加します。

```js
api.registerTool({
  id: "my_tool",         // 必須
  name: "マイツール",    // ボタンの title に表示
  icon: "◆"             // ボタン内 HTML（絵文字・HTMLどちらも可）
});
```

アクティブなツールか確認するには:

```js
if (api.activeModTool?.id === "my_tool") { ... }
```

---

## registerBrush(brush)

カスタムブラシを登録します。ストローク描画を自分でコントロールできます。

```js
api.registerBrush({
  id: "my_brush",
  name: "マイブラシ",
  icon: "🖌",
  // 必須: ストロークの全ポイントを毎フレーム受け取って描画する
  draw(ctx, points, opts) {
    ctx.save();
    ctx.strokeStyle = opts.color || "#fff";
    ctx.lineWidth = opts.sw || 4;
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();
    ctx.restore();
  },
  // 任意: レイヤーパネルのサムネイル用SVGを返す
  toSVG(shape) { ... }
});
```

`draw(ctx, points, opts)` は、ストローク中は毎回**全ポイント配列**（`{ x, y }` の配列）を受け取って呼ばれます
（`onStart`/`onMove`/`onEnd` のような分割コールバックはありません）。`opts` は描画中
（ストロークプレビュー時）は `{ color, sw, opa, preview: true }`、確定後の再描画時は
保存された shape オブジェクトそのものが渡されます。

---

## registerShapeType(type, renderer)

カスタム図形タイプを登録します。`draw` が必須で、残りは省略可能です。

```js
api.registerShapeType("my_shape", {
  // 必須: Canvas 2D で図形を描画する
  draw(ctx, s) {
    ctx.save();
    ctx.globalAlpha = (s.opa || 100) / 100;
    ctx.strokeStyle = s.color || "#fff";
    ctx.lineWidth = s.sw || 2;
    // ... 描画処理 ...
    ctx.restore();
  },

  // バウンディングボックスを返す
  getBounds(s) {
    return { x: s.x, y: s.y, w: s.w, h: s.h };
  },

  // 中心座標を返す
  getCenter(s) {
    return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  },

  // 移動
  move(s, dx, dy) {
    s.x += dx;
    s.y += dy;
  },

  // リサイズ（handle: 'se'|'sw'|'ne'|'nw'|'n'|'s'|'e'|'w'）
  resize(s, handle, start, nx, ny, nw, nh) {
    s.x = nx; s.y = ny;
    s.w = Math.max(4, nw);
    s.h = Math.max(4, nh);
  },

  // プレビュー・HTML書き出し用（座標は図形の中心が原点）
  toSVG(s) {
    return `<rect x="${-s.w / 2}" y="${-s.h / 2}" width="${s.w}" height="${s.h}"
              fill="none" stroke="${s.color}" stroke-width="${s.sw || 2}"/>`;
  }
});
```

> **プレビューと HTML 書き出しへの出し方**（どちらも同じ HTML/CSS/JS を使うので、見た目がズレません）。
> 次の順に、書いてある最初のものが使われます。`draw` は常に必須で、デザインタブの画面に使われます。
>
> | 項目 | 役割 |
> |---|---|
> | `toHTML(shape, info)` | 図形の中身を HTML 文字列で返す。枠（`getBounds` の大きさ）いっぱいに広がる。動かしたいときはこれ |
> | `toSVG(shape, info)` | SVG の断片を返す。**座標は図形の中心が原点**（`info.cx / cy / x / y / w / h` に中心と枠が入る） |
> | （どちらも無いとき） | `draw()` で描いた見た目を**画像**にして出す。動かない図形になる |
> | `css(shape, selector)` | この図形用の CSS を返す（`@keyframes` など）。`selector` は `.el-<id>`。書き出しにも入る |
> | `mount(el, shape, info)` | 要素ができたあとに1回呼ばれる（タイマー・イベントで動かす用）。`el` は図形の外側の要素 |
>
> `info` は `{ id, cls, width, height }`（`toSVG` では位置も入ります）。`shape` は複製なので書き換えても作品は変わりません。
> **`mount` は書き出しページに「ソースコードだけ」が埋め込まれます。** MODの外の変数・関数や `AnimationApp` は書き出し先に無いので使えません（関数の中で完結させてください）。
> 回転は `s.rot` を MOD 側で描いてください（自動では回りません）。

---

## addShape(shape)

キャンバスに図形を追加します。アクティブレイヤーに自動で配置されます。

```js
api.addShape({
  type: "my_shape",      // registerShapeType で登録した type
  name: "マイ図形",      // レイヤーパネルの表示名
  x: 100, y: 100,
  w: 120, h: 80,
  // color / sw / opa / dash / fill / rot は省略時にエディタ設定値が使われる
});
```

**Shape の共通フィールド:**

| フィールド | 型 | 説明 |
|---|---|---|
| `type` | string | 図形タイプ |
| `name` | string | レイヤーパネル表示名 |
| `color` | string | 色 (CSS color) |
| `sw` | number | 線の太さ |
| `opa` | number | 不透明度 (0–100) |
| `dash` | string | 破線パターン例: `"5,3"` |
| `fill` | boolean | 塗りつぶし |
| `rot` | number | 回転角度 (度) |
| `hidden` | boolean | 個別非表示 |
| `engine` | string | `"canvas2d"` (省略時) または `"threejs"` |
| `layerId` | string | 配置レイヤー (省略時はアクティブレイヤー) |

---

## getSelected()

現在選択中の図形オブジェクトを返します。未選択時は `null`。

```js
const s = api.getSelected();
if (s) console.log(s.type, s.x, s.y);
```

---

## setSelectedPatch(patch)

選択中の図形のプロパティを更新し、パネルを同期します。

```js
api.setSelectedPatch({ color: "#ff0000", sw: 4 });
```

---

## redraw()

キャンバスを再描画します。

```js
api.redraw();
```

---

## registerTriggerBlock(type, spec) / registerActionBlock(type, spec)

コーディングタブ（Blockly）に、独自のトリガー・アクションブロックを追加します。

追加したブロックは、既存のトリガー/アクション（クリック・スクロール・拡大・移動…）と
同じ仕組みに間借りするので、ツールボックスへの表示・CSS/JS生成・警告チェックは
自動でついてきます。MOD側で追加の登録は不要です。そのぶん、`trigger` / `action` には
**既存の種別のどれか**を指定する必要があります（表は下記）。まったく新しい効果を
CSSレベルから足したい場合はこの2つの対象外です。

```js
// アクションブロックの例: 傾ける(skew)を使った「グリッチ」ブロック
api.registerActionBlock("mod_glitch", {
  action: "skew",              // 必須。INTERACTION_ACTION_TYPES のいずれか
  category: "action",          // 省略可。"action"(既定) / "entrance" / "exit" / "loop"
  duration: 0.3,                // 省略可。時間欄の既定値（秒）
  parts: [{ el: "TARGET_EL" }, "にグリッチをかける"],
  tooltip: "一瞬だけガタつかせます",
  toParams: (block) => ({ dx: 20, dy: -10 })
});

// トリガーブロックの例: ダブルタップ(dblclickを流用)
api.registerTriggerBlock("mod_when_double_tap", {
  trigger: "dblclick",         // 必須。INTERACTION_TRIGGER_TYPES のいずれか
  toggleMode: "toggle",        // 必須。INTERACTION_TOGGLE_MODES のいずれか
  parts: [{ el: "TRIGGER_EL" }, "をダブルタップしたら"]
});
```

`type` はアプリ内で一意な識別子です。他のMODや組み込みブロックと衝突しないよう、
`"mod_<あなたのMODのid>_..."` のように名前空間を切ってください。重複していたり
`trigger`/`action` が未対応の種別だと、コンソールに警告を出して登録を拒否します
（`false` が返ります）。

`parts` は、Blockly ブロックに並べる部品の指定です。
`{ el: "NAME" }`（図形選択）・`{ num: "NAME", def, min, max, step }`（数値）・
`{ menu: "NAME", options }`（選択肢）・`{ text: "NAME", def }`（文字入力）・
文字列そのまま（ラベル）が使えます。

**INTERACTION_TRIGGER_TYPES**: `click` `dblclick` `hover` `press` `inview` `load`
`key` `scroll` `scrollpage` `scrollany` `timer` `scrollview` `scrollprogress`

**INTERACTION_TOGGLE_MODES**: `once`（1回きり）`hold`（押している/乗っている間）
`toggle`（ON/OFF切り替え）`scrub`（スクロール位置に連動。`scrollview`/`scrollprogress`専用）

**INTERACTION_ACTION_TYPES**: `scale` `fade` `move` `slide` `rotate` `show` `hide`
`skew` `flip` `stretch` `blur` `brightness` `grayscale` `saturate` `hue` `glow`
`pulse` `spin` `float` `shake` `swing` `blink` `bounce` `path`

`toParams(block)` は単一の `{ type: action, params }` を、`toActions(block)` は
複数のアクション `[{ type, params }, ...]` を組み立てます（どちらか一方が必須）。
複数のアクションを1ブロックにまとめたい場合（例: 拡大しながらフェード）は
`toActions` を使ってください。組み込みの「大きくしながら出す」ブロックが実例です。

---

## registerUI(ui)

任意のパネルエリアにカスタム UI を追加します。

```js
api.registerUI({
  id: "my_ui",
  position: "right",     // "top" | "right" | "bottom" | "left" | "editor-top"
  title: "マイ設定",     // オプション
  html: `<button onclick="doSomething()">実行</button>`,

  // render / onMount で DOM を直接操作することもできる
  render(wrap, api) { ... },
  onMount(wrap, api) { ... }
});
```

---

## registerFileMenuItem(item)

ファイルメニューにアイテムを追加します。

```js
api.registerFileMenuItem({
  id: "my_export",
  label: "カスタム書き出し",
  icon: "ti-download",   // Tabler Icons クラス名（省略可）
  onClick(api) {
    // 書き出し処理
  }
});
```

---

## createLayer(options)

新しいレイヤーを作成してレイヤーパネルに追加します。作成したレイヤーがアクティブになります。

```js
const layer = api.createLayer({
  name: "WebGL Effects",    // 省略時 "New Layer"
  type: "normal",           // "normal"（省略時）または "folder"
  parentId: null,           // フォルダ内に入れる場合は親フォルダの id
  color: "#8b5cf6",         // レイヤーパネルのカラードット（省略時なし）
  visible: true,            // 省略時 true
  locked: false,            // 省略時 false
  opacity: 1,               // 0.0〜1.0（省略時 1）
  blendMode: "source-over"  // CSS globalCompositeOperation（省略時 "source-over"）
});
// → 作成したレイヤーオブジェクトを返す
```

**典型的な使い方（addObject と組み合わせる）:**

```js
const layer = api.createLayer({ name: "Particle Layer", color: "#ff9900" });

api.addObject({
  engine: "threejs",
  type: "particle",
  name: "パーティクル",
  layerId: layer.id       // 作成したレイヤーに配置
});
```

**フォルダを作成してレイヤーを入れる:**

```js
const folder = api.createLayer({ name: "WebGL Group", type: "folder" });
const child  = api.createLayer({ name: "Effects",     parentId: folder.id });
```

> `type: "folder"` のレイヤーは `addShape` / `addObject` の対象になりません。
> 図形の追加先は `getDrawableActiveLayerId()` が自動的に子レイヤーへ振り分けます。

---

## getLayers / isLayerVisible / isLayerLocked

```js
// 全レイヤーを取得
const layers = api.getLayers();
// 例: [ { id, name, type, visible, locked, opacity, ... }, ... ]

// レイヤー状態の確認（フォルダの継承も考慮）
api.isLayerVisible("layer-1");  // → boolean
api.isLayerLocked("layer-1");   // → boolean
```

---

## addObject(obj) / removeObject(id) / updateObject(id, patch)

Three.js など非 Canvas2D エンジンのオブジェクトを shapes[] に登録します。

```js
const obj = api.addObject({
  type: "my_3d_object",
  engine: "threejs",          // 省略時 "threejs"
  name: "3Dオブジェクト",
  color: "#3B8AE6",
  sw: 1, opa: 100, dash: "0", fill: false
});

api.updateObject(obj.id, { name: "名前変更" });
api.removeObject(obj.id);
```

---

## registerThreeRenderer(callbacks)

Three.js レンダラーがレイヤー状態の変化を受け取るためのコールバックを登録します。

```js
api.registerThreeRenderer({
  onLayerVisibility(layerId, visible) { ... },
  onLayerLock(layerId, locked)        { ... },
  onObjectHidden(objectId, hidden, shape) { ... }
});
```

---

## physics — 物理演算の操作・読み取り・イベント

`api.physics`（= `window.AnimationApp.physics`）は、**キャンバスタブ（プレビュー）で物理演算が動いている間だけ**働きます。
動いていないときは `false` / `null` / `[]` を返し、例外は投げません。まず `isRunning()` で確かめてください。
`target` には、図形オブジェクト・図形の id・`"el-<id>"` のどれでも渡せます。既存の API は変わりません（追加のみ）。

```js
if (api.physics.isRunning()) {
  api.physics.setVelocity(shape, 600, -300);   // px/秒（固定中の図形には効きません）
  const b = api.physics.getBody(shape);        // { id, cls, x, y, angle, vx, vy, spin, mass, fixed, sleeping, broken, health, maxHealth, … }
}

const off = api.physics.on('broken', e => api.toast('ti-bolt', e.id + ' が壊れた'));
// off() で購読解除。キャンバスを開き直しても購読は残ります。
api.physics.on('collision', e => console.log(e.id, e.detail.speed), { target: shape });
```

| 種類 | メソッド |
|---|---|
| 状態 | `isRunning()` / `getInfo()` → `{simTime, simSteps, debris, links, awake, bodyCount}` / `events`（イベント名の一覧） |
| 読み取り | `getBody(target)` / `getBodies()` |
| 動かす | `setVelocity(t,vx,vy)` / `addVelocity(t,vx,vy)` / `applyForce(t,fx,fy)` / `applyTorque(t,n)` / `setAngularVelocity(t,deg/秒)` / `setLock(t,'free'｜'norot'｜'h'｜'v'｜'pin')` / `setGravity(x,y)` / `pause()` / `resume()` |
| 固定・初期化 | `fix(t)` / `release(t)` / `reset(t)` / `makeDraggable(t)` |
| 素材・性質 | `setMaterial(t,kind)` / `setMass(t,m)` / `setDurability(t,v)` |
| 破壊・耐久力 | `damage(t,n)` / `heal(t,n)` / `repair(t)` / `crack(t)` / `shatter(t)` / `explode(t,半径,強さ)` |
| ロープ・バネ | `connectSpring(a,b,硬さ,長さ)` / `connectRope(a,b,長さ,たるみ)` / `unlink(t)` / `cutRope(a,b,位置%)` |
| 汎用 | `command(action, target, x, y, other)`（ブロックと同じ命令名。上のメソッドに無いものはこちら） |
| イベント | `on(type, handler, {target})` → 解除関数 |

イベント `type`: `collision`（detail: other, speed, energy）/ `cracked` / `chipped` / `broken` / `health`（detail: health, percent）/ `repaired` / `cut` / `grab` / `release`。
`handler` には `{ type, id, cls, detail }` が渡されます。

注意: 物理演算は巻き戻せません。ルールやMODからの操作は、プレビューを開き直すと初期状態に戻ります。

---

## on / off / once — ライフサイクルイベント

本体の出来事を MOD から購読できます。購読者がいなければ本体の処理は増えません。ハンドラーで例外が出ても、
他のハンドラーや本体には影響しません（コンソールに出ます）。

```js
const off = api.on("shapeAdd", e => console.log("追加", e.id, e.shape));
off();                                  // 購読解除（api.off("shapeAdd", fn) でも可）
api.once("projectLoad", e => { /* 1回だけ */ });
api.eventTypes;                         // 使えるイベント名の一覧
```

| イベント | 届くタイミング | 受け取る値（`e.type` に加えて） |
|---|---|---|
| `projectNew` | 新しい作品を作った | `width`, `height` |
| `projectLoad` | 作品（.mlc・サンプル）を読み込んだ | `name` |
| `projectSave` | .mlc を保存した | `name` |
| `shapeAdd` | 図形が増えた | `id`, `shape` |
| `shapeChange` | 図形の中身が変わった | `id`, `shape`, `changed`（変わった項目名の配列） |
| `shapeRemove` | 図形が消えた | `id`, `shape`（消える直前のオブジェクト） |
| `selectionChange` | 選択が変わった | `selected`（主な選択のid）, `ids` |
| `previewStart` / `previewStop` | キャンバスタブ（プレビュー）に入った／出た | — |
| `exportStart` / `exportEnd` | HTML書き出しの開始／終了 | `format`, `exportEnd` は `ok`（成功なら `name`、失敗なら `error`） |
| `modEnable` / `modDisable` | MODの有効化・無効化・アンインストール | `id`, `reason`（`toggle` / `uninstall`） |
| `tabChange` | タブが切り替わった（組み込みのタブも含む。同じタブを開き直したときは届かない） | `id`（開いたタブ）, `previous`（離れたタブ） |
| `dataChange` | `api.data` の中身が変わった（`set` / `setAll` / `remove` / `clear`、元に戻す／やり直す） | `modId`, `key`（まとめて変えたときは `null`）, `source`（`set` / `setAll` / `remove` / `clear` / `undo`） |

- 図形と選択のイベントは、描き直しのたびに前回との差分を調べて届けます（1フレームに1回まとめて判定）。
  Undo/Redo や他のMODによる変更も届きます。**図形が非常に多い作品では、購読中はわずかに重くなります。**
- 作品の読み込み・新規作成の直後は、既存の図形を「追加」として大量に通知しません（`projectLoad` / `projectNew` だけが届きます）。
- `modEnable` / `modDisable` が届いた時点では、まだMODは止まっていません。実際の切り替えは次の読み込みからです。
  後片付けや保存はここで行えます。

---

## data — MOD専用データの保存

MODごとの設定やデータを `.mlc` ファイルの中（`modData`）に保存・復元します。

```js
api.data.set("my_mod", "settings", { grid: 20, theme: "dark" });
api.data.get("my_mod", "settings");            // → { grid: 20, theme: "dark" }
api.data.get("my_mod", "nothing", 5);          // → 5（無いときの既定値）
api.data.get("my_mod");                         // → そのMODのデータ全部

// データ形式を変えたとき: 「今の形式のバージョン」と、古いデータを新しくする関数を登録
api.data.registerMigration("my_mod", {
  version: 2,
  migrate(data, fromVersion) { return { ...data, grid: data.gridSize ?? 20 }; }
});
```

| メソッド | 説明 |
|---|---|
| `set(modId, key, value)` / `setAll(modId, obj)` | 保存する。値は JSON にできるものだけ（関数は `TypeError`）。MODごとの上限は 1MB（超えると `RangeError`。失敗しても何も変わらない） |
| `get(modId, key?, fallback?)` | 取り出す。返ってくるのはコピーなので、書き換えても保存内容は変わらない |
| `remove(modId, key)` / `clear(modId)` / `has(modId, key?)` / `list()` | 削除・確認・データのあるMOD一覧 |
| `registerMigration(modId, {version, migrate})` | 今のデータ形式のバージョン（1以上の整数）と移行関数。保存済みデータのほうが古ければすぐ `migrate(data, fromVersion)` を呼ぶ。失敗しても元のデータは残る |
| `getVersion(modId)` / `status(modId)` | `status` は `ok` / `needsMigration` / `newer`（このMODより新しい形式） / `missingMod`（MODが入っていない） / `none` |
| `getMissingMods()` | この作品が必要とするのに、いま入っていないMODのid |

- MODが入っていない環境で開いても、データは捨てずに持ち続け、保存し直すとそのまま残ります。
  データを預けたMODは「必要なMOD」として扱われ、無い環境で開くと警告が出ます。
- `modData` を持たない古いファイルも、そのまま開けます。壊れた項目は無視されます。新規作成すると空になります。
- **Undo/Redo の対象**です。`set` / `setAll` / `remove` / `clear` は、図形の変更と同じように ⌘Z で元に戻り、やり直せます。
  同じキーの変更が続くとき（スライダーの連続操作など）は1回にまとまります。`api.scene.transaction(fn)` の中で呼べば、図形の変更と一緒に**1回の Undo** になります。
  MODの内部状態など、元に戻したくない値は、最後の引数に `{ undo: false }` を渡します（`api.data.set(modId, key, value, { undo: false })`）。値が変わらない `set` は何も起こしません。
  元に戻した／やり直したときも、`dataChange`（`source: 'undo'`）が届くので、MODの画面に写している値はそこで更新してください。
- `set` すると「未保存」になります。

---

## scene — 図形・レイヤーの一括操作

検索・一括更新・複製・グループ化・レイヤー移動と、複数の操作を **1回のUndo** にまとめる `transaction()` です。
`targets` には、図形オブジェクト・図形のid・それらの配列・判定関数 `(shape) => boolean` を渡せます。
どの操作も1回のUndoになります（`transaction` の中で呼べば外側の1回にまとまります）。

```js
const s = api.scene;
s.transaction(() => {                           // まとめて1回のUndo。途中で例外が出ると全部元に戻る
  const boxes = s.find({ type: "rect", nameIncludes: "box" });
  s.update(boxes, shape => ({ color: "#ff0000" }));
  const copies = s.duplicate(boxes, { dx: 100, dy: 0 });
  s.group(copies);
}, "ボックスを複製");
```

| メソッド | 説明 |
|---|---|
| `find(query)` / `get(idOrShape)` | `query`: `type`, `types[]`, `name`（文字列/RegExp）, `nameIncludes`, `layerId`, `groupId`, `modId`, `engine`, `hidden`, `selected`, `where(fn)` |
| `add(shape または配列)` | 図形を追加し、追加した図形の配列を返す（既定値は `addShape` と同じ） |
| `update(targets, patch または (shape)=>patch)` | 一括更新 |
| `remove(targets)` / `move(targets, dx, dy)` | 削除（件数を返す）/ 移動（図形の種類ごとの座標は本体が扱う） |
| `duplicate(targets, {dx, dy, layerId})` | 複製（既定は右下に16px）。同じグループだった図形は新しい1つのグループになる |
| `group(targets, name?)` / `ungroup(targets または groupId)` / `getGroupMembers(groupId)` | 2個以上でグループ化（`groupId` を返す）/ 解除 / 一覧 |
| `getSelection()` / `select(targets)` | 選択の取得・変更 |
| `moveToLayer(targets, layerId)` | 図形を別のレイヤーへ（フォルダは不可） |
| `updateLayer(layerId, patch)` | `name`, `color`, `visible`, `locked`, `opacity`, `blendMode`, `collapsed` だけ変えられる |
| `moveLayer(layerId, {to, parentId})` | 並び順（0 = いちばん下）とフォルダへの出し入れ（`parentId: null` で外へ。自分の中には入れない） |
| `transaction(fn, label?)` | 同期処理を1回のUndoにまとめる。`fn` が例外を投げたら図形も履歴も元に戻す。何も変わらなければ履歴に積まない。Promise は待たない |

---

## blocks — 独自のカテゴリ・ブロック・JS生成

`api.blocks` は、MOD が **自分のブロックと、そのJavaScript生成**をコーディングタブへ足すための入口です。
既存の `registerTriggerBlock` / `registerActionBlock`（既存の動きの組み合わせ）は、これまでどおり使えます。

```js
api.blocks.registerCategory("mymod_cat", { name: "マイMOD", colour: 160 });   // ツールボックスのカテゴリ（colour は色相 0–360）

// 動作ブロック（文）
api.blocks.register("mod_mymod_log", {
  kind: "action", category: "mymod_cat",
  parts: ["記録する", { text: "MSG", def: "hi" }, { checkbox: "LOUD", def: true }, "大きく"],
  runtime: "function myLog(m, loud) { console.log(loud ? String(m).toUpperCase() : m); }",
  code: c => `myLog(${c.json(c.field("MSG"))}, ${c.checked("LOUD")});`
});
// 値ブロック（数・文字・はい/いいえ）と、条件ブロック（output が Boolean の値ブロック）
api.blocks.register("mod_mymod_double", { kind: "value", category: "mymod_cat", output: "Number",
  parts: ["2倍", { value: "V", check: "Number" }], code: c => `${c.value("V", 0)} * 2` });
api.blocks.register("mod_mymod_big", { kind: "condition", category: "mymod_cat",
  parts: [{ value: "V", check: "Number" }, "が10より大きい"], code: c => `${c.value("V", 0)} > 10` });
// イベントブロック（帽子。トリガーのカテゴリに並ぶ）
api.blocks.register("mod_mymod_when", { kind: "event", parts: ["アプリの準備ができたとき"],
  wrap: c => `(async function () {\n${c.body}})();` });
```

| spec の項目 | 説明 |
|---|---|
| `kind` | `action`（文）/ `value`（値）/ `condition`（はい/いいえ）/ `event`（帽子） |
| `parts` | ブロックの見た目。文字列、`{ text }` `{ num }` `{ menu }` `{ el }`（図形の選択）に加えて、`{ value: "名前", check }`（値をつなぐ穴）、`{ statement: "名前" }`（中に文を入れる口）、`{ checkbox: "名前", def }` |
| `category` | `registerCategory` で登録したid。省略すると「MOD: ＜MOD名＞」に入る。`event` は常に「トリガー」に並ぶ |
| `output` | `value` の型。`"Number"` / `"String"` / `"Boolean"` または `null`（何でも）。独自の型名（例 `"mod_a:Vector"`）も使える |
| `code(c)` | JS文字列を返す。`action` は文、`value`/`condition` は式（`await` は使えません） |
| `wrap(c)` | `event` 用。`c.body`（下につながった処理のJS）を包んで、イベントを待ち受けるコードを返す |
| `runtime` | 生成コードが使う補助関数など。そのMODのブロックを使った作品にだけ同梱される |
| `colour` / `tooltip` | 色相 / ツールチップ |

`code` / `wrap` に渡る `c`: `c.field(名前)` / `c.number(名前)` / `c.checked(名前)` / `c.value(名前, 既定値)` / `c.statements(名前)` /
`c.selector(図形の項目名)`（その図形のCSSセレクタ）/ `c.json(値)` / `c.block`。

**守られること**
- **書き出したHTMLの中でも動きます。** 書き出しには本体の `AnimationApp` が入らないので、生成コードは `AnimationApp` に頼れません。必要な関数は `runtime` に文字列で渡してください。
- 生成コードは書き出す前に**構文チェック**されます。壊れていたらそのブロックだけが止まり（式は既定値になる）、コーディングタブに警告が出ます。`code()` が例外を投げても同じです。
- 動作ブロックの中身は `try/catch` で包まれ、実行時に失敗しても他のブロックは動き続けます（コンソールに出ます）。
- **MODが入っていない環境で開いても、ブロックは捨てられません。** 「MODが入っていません」の印として保持され、保存し直しても中身が残り、MODを入れ直すと元に戻ります（警告も出ます）。
- どのイベントにもつながっていないMODブロックは、動きません。

**MOD間の連携**: 値ブロックの `output` と、穴の `check` に**同じ型名**を使えば、別のMODのブロックをつなげられます（型が違えばつながりません）。
`api.blocks.list({ modId, kind, category })` / `get(type)` / `listCategories()` / `onRegister(fn)`（他のMODのブロックを調べる・登録を待つ）が使えます。
`type` は他と重ならない名前に（`mod_<MOD名>_…` を推奨。既存のブロックや他のMODと重なると登録されません）。

---

**ループの暴走止め**: ブロックの `code` / `wrap` / `runtime` が出すJSに `while (…)` や `for (a; b; c)` があると、本体が条件に見張り役（`__modLp`）を自動で差し込みます
（プレビューにも、書き出したHTMLにも入ります）。`await` を含まない同じループが**3秒以上**回り続けると、例外を投げて止めます（`await` を含むループは、譲るたびに数え直すので止まりません）。
`for…of` / `for…in`、再帰、`forEach`、`setInterval` は対象外です。コードを解析できないときは、保護なしで元のコードを使い、ログに警告を残します。

## MODの権限・名前空間・エラー隔離・ログ・依存関係

> **大事な前提**: MODは利用者が自分で入れる JavaScript で、ブラウザ上では本体と同じ権限で動きます。ここでの「権限」は、
> MOD API の入口で止める仕組みです。MODが何をするつもりかを**宣言させ、入れる前に利用者に見せ**、宣言していない操作を
> **うっかり／想定外に行ったときに止める**ためのもので、**悪意あるコードを閉じ込める安全な隔離（サンドボックス）ではありません**
> （MODが `window` や `document` を直接触ることまでは止められません）。信頼できるMODだけ入れてください。

`mod.json` に、次の項目を書けます（すべて省略可能。省略した従来のMODはこれまでどおり動きます）。

```json
{
  "id": "my_mod", "name": "マイMOD", "version": "1.2.0",
  "apiVersion": ">=1.2",
  "permissions": ["ui", "shapes.read", "blocks", "data"],
  "dependencies": { "base_mod": "^1.0" }
}
```

| 項目 | 説明 |
|---|---|
| `apiVersion` | 必要な MOD API のバージョン範囲（`api.apiVersion`、いまは `1.5.0`）。満たさないMODは入れられず、起動時は理由つきで止まる。範囲は `*` `1.2` `^1.0` `~1.2` `>=1.0 <2` など |
| `permissions` | 使う操作の宣言。**書いたMODだけ**、宣言のない操作が止まり（`ModPermissionError`）、idの名前空間も確認される。書かないMODは従来どおり全機能（確認はしない） |
| `isolation` | `"sandbox"` を書くと、本体から隔離された場所で動く（`permissions` が必須。`network` は使えない）。詳しくは「サンドボックスMOD」 |
| `updateUrl` | 更新の確認先（https）。MOD一覧の「更新を確認」で、利用者が押したときだけ問い合わせる。詳しくは「配布」 |
| `dependencies` | 依存するMODのidとバージョン範囲（`{ "base_mod": "^1.0" }`、または `["base_mod"]`）。依存先が無い・合わないMODは入れられず、起動時は依存先を先に動かす。依存先をアンインストールするときは、依存するMODを知らせる |

**権限の一覧**

| 権限 | 使える操作 |
|---|---|
| `ui` | `registerUI` / `registerFileMenuItem` / `registerTool` / `registerBrush` / `getUIArea` / `dialog.*` |
| `shapes.read` | `getSelected` / `getLayers` / `getObjectsBy*` / `isLayer*` / `getSceneSnapshot` / `scene.find・get・getSelection・getGroupMembers` |
| `shapes.write` | `addShape` / `addObject` / `updateObject` / `removeObject` / `setSelectedPatch` / `createLayer` / `registerShapeType` / `registerThreeRenderer` / `scene` の変更系 |
| `blocks` | `registerTriggerBlock` / `registerActionBlock` / `blocks.*` |
| `physics` | `physics.*` |
| `data` | `data.*`（自分のMODのデータ） |
| `data.others` | 他のMODのデータを読み書きする |
| `events` | `on` / `off` / `once` / `physics.on` |
| `network` | `libraries.load` / `declare` / `get` |
| `tabs` | `tabs.register` / `unregister` / `open`（`tabs.getActive` / `list` は権限なし、`tabs.onChange` は `events`） |

`registerMod` / `toast` / `setStatus` / `redraw` / `getBounds` / `getCenter` / `getAsset` / `log` / `getModInfo` / `settings.*` は権限なしで使えます。

**名前空間**（`permissions` を書いたMODのみ）: `registerTool` / `registerBrush` / `registerUI` / `registerFileMenuItem` / `registerShapeType` / `registerTriggerBlock` / `registerActionBlock` /
`blocks.register` / `blocks.registerCategory` の id は、MOD名で始めます（`my_mod_xxx` または `mod_my_mod_xxx`。`.` `:` `-` 区切りも可）。違うと `ModNamespaceError`。
`data` は自分のMOD名以外を指すと（`data.others` が無ければ）止まります。

**エラーの隔離と停止**（すべてのZIP MODに効く）: MODが渡したコールバック（ツール・ブラシ・図形の描画・UI・ブロックの `code` など、`api.on` / `physics.on` のハンドラー、`data` の移行）が例外を投げても、
本体には波及せず、そのMODのログに記録されます。**10秒のうちに5回続くと、そのMODを停止**します（購読の解除・以後のコールバック停止）。
MOD一覧に「エラーで停止中」と理由が出て、再読み込みで復帰します。
`async` のコールバックが失敗（Promise が reject）した場合も同じように数えます。また、1回の処理が **250ms を超える**とエラーと同じ扱いで数えます（長く続くと画面が固まるため）。

**ログ**: `api.log.info / warn / error / debug(...)` は、そのMOD専用のログ（直近200件）に残り、コンソールにも出ます。
MOD一覧の「ログ」ボタンで見られ、コピーできます。`api.getModLogs(modId)` / `api.getModInfo(modId)`（権限・停止状態・エラー数）でも読めます。

**窓口の保護**（`permissions` を書いたMODのみ）:
- 本体のAPI（`AnimationApp.registerUI = ...` や `delete AnimationApp.toast`、`physics.xxx = ...` など）は書き換えられません（`ModPermissionError`）。新しい名前の代入は、そのMOD専用の置き場に入り、他のMODや本体には影響しません。`permissions` を書かない従来のMODは、これまでどおり書き換えられますが、ログに警告が残ります。
- 「図形を読む」権限（`shapes.read`）だけで `shapes.write` を持たないMODには、`getSelected` / `getLayers` / `getObjectsBy*` / `getSceneSnapshot` / `scene.find・get・…` の結果と、`api.on` で届くイベントの中身が**複製**で渡されます（書き換えても本物には届かない）。`shapes.write` を宣言すると本物の参照が渡ります。

**そのほかの上限**（すべてのMODに効く）: `api.log` は1秒あたり100件まで（超えた分は省略され、そのことがログに残る）。インストール時、mod.json の `id` は半角の英数字・`_` `-` `.` だけ（英数字から始め、64文字以内）、ZIPは30MBまで・ファイルは500個まで・展開後80MBまで、`..` を含むパスは取り込まれません。

**MODの窓口**: MODの `main.js` を実行している**間だけ**、`window.AnimationApp` はそのMOD専用の窓口になります（`api.modId` と `api.log` が増える）。
`main.js` の先頭で `const api = window.AnimationApp;` として持っておいてください。また、コードの中の **`AnimationApp` という名前そのもの**もそのMODの窓口に固定されるので、`setTimeout` や `await` のあとで `AnimationApp.xxx` と書いても権限・ログ・エラー隔離が効きます（`const AnimationApp = window.AnimationApp;` と書いても動きます）。ただし `window.AnimationApp` と明示して、`main.js` の終了後に読むと、窓口を通らない本物が返ります。

---

## settings — MODの設定

MODの設定項目を宣言すると、**MOD一覧に「設定」ボタンが出て**、本体のデザインで編集できます。値は利用者のブラウザ（localStorage）にMODごとに保存され、**作品ファイルには入りません**（作品ごとのデータは `api.data`）。権限は要りません。

```js
const api = window.AnimationApp;
api.registerMod({ id: 'my_mod' });
api.settings.declare({ title: 'マイMOD', fields: [
  { key: 'speed', type: 'number', label: '速さ', default: 5, min: 1, max: 10, step: 1 },
  { key: 'on',    type: 'boolean', label: '有効', default: true },
  { key: 'mode',  type: 'select', label: '方式', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }
] });
api.settings.onChange(e => api.log.info(e.key, '→', e.value));   // 変更通知
const speed = api.settings.get('speed');
```

| 項目 | 内容 |
|---|---|
| `type` | `boolean` / `number` / `range`（スライダー）/ `string` / `select`（`options` が必要）/ `color`（`#rrggbb`）。省略すると `default` の型から決まる |
| `label` `description` | 画面に出す名前と補足 |
| `default` | 既定値（省略すると型ごとの既定: false / min または 0 / 先頭の選択肢 / `#ffffff` / 空文字） |
| `min` `max` `step` | `number` と `range` の範囲と刻み。範囲外の値は**丸められる** |
| `maxLength` | `string` の最大文字数（既定 1000） |

| メソッド | 内容 |
|---|---|
| `declare(schema, {title})` | 設定項目を宣言する（配列、または `{ title, fields }`）。おかしい宣言は `TypeError` |
| `get(key)` / `getAll()` | 現在の値（保存された値、なければ既定値） |
| `set(key, value)` | 値を変える。型と範囲に合わせて整えた値を返し、変わっていれば `onChange` が呼ばれる |
| `reset(key?)` | 既定値に戻す（`key` を省くと全部） |
| `onChange(fn)` | `fn({ key, value, oldValue, modId })`。解除する関数を返す。例外はMODのエラーとして数えられる |
| `open()` | 設定ダイアログを開く。OKなら変更を保存して `{key: value}`、キャンセルは `null` |
| `has()` / `getSchema()` | 宣言済みか／宣言の写し |

`api.settings` は窓口（`api.modId` のMOD専用）を通すと `modId` が自動で入ります。窓口を通さない本物（`AnimationApp.settings`）は、`get(modId, key)` のように **最初の引数が `modId`** です。
MODをアンインストールしても設定は残ります（入れ直すと続きから使えます）。

---

## dialog — ダイアログとフォーム

`window.alert` / `confirm` / `prompt` の代わりに、アプリのデザインで出します。すべて Promise を返し、Esc や背景のクリックはキャンセル扱いです。**権限 `ui` が必要**です。文字は **HTMLとして解釈されません**。

| メソッド | 戻り値 |
|---|---|
| `dialog.alert(message \| { title, message })` | `void`（閉じたとき） |
| `dialog.confirm({ title, message, okLabel, cancelLabel, danger })` | `true` / `false` |
| `dialog.prompt({ title, message, value, placeholder, okLabel })` | 入力した文字、キャンセルは `null` |
| `dialog.form({ title, message, fields, values, okLabel })` | `{ key: value }`、キャンセルは `null` |

`fields` は `settings.declare` と同じ書き方で、`values` で初期値を渡せます。

```js
const r = await api.dialog.form({ title: '星を作る', fields: [
  { key: 'n', type: 'number', label: '個数', default: 5, min: 1, max: 50 },
  { key: 'col', type: 'color', label: '色', default: '#ffcc00' }
] });
if (r) makeStars(r.n, r.col);
```

---

## 権限をあとから外す

MOD一覧の「権限」ボタンから、MODが使える権限を**利用者があとから**外せます（宣言したMODは、宣言した権限の中から。`permissions` を書かない従来のMODは、全部の中から）。

- 外した権限が必要な操作は、使うと `ModPermissionError` で止まります（ログに「利用者が権限を許可していない」と残ります）。
- `events` / `physics` を外すと、そのMODの購読は**すぐ解除**されます。画面に足したボタンなどは、再読み込みで消えます。
- 従来のMODは、権限を外した時点から「権限を確認する」扱いになり、図形の読み取りは複製になります（`shapes.write` を外したとき）。名前空間の確認は、宣言したMODだけです。
- 設定は利用者のブラウザに、MODごとに保存されます。「初期状態に戻す」か、すべて許可すると、元に戻ります。
- `api.getModInfo(modId)` の `permissions` は、いま使える権限（外したものを除く）、`declaredPermissions` は宣言した権限です。

---

## 配布: チェックサム・署名・更新

**インストール時の確認**: 次のどれかに当てはまるMODを入れるとき、内容を見せて確認します。

- 権限を宣言している（`permissions`）、署名がある、`isolation: "sandbox"`、すでに同じ id が入っている（更新）。

確認には、MODの名前・版、権限、**更新の内容**（`ver 1.0.0 → ver 1.1.0（新しい版）` / 同じ版 / 古い版に戻ります）、署名の状態、ZIPの **SHA-256** が出ます。
SHA-256 は、配布元が公開した値と見比べられます。署名も権限の宣言もなく、初めて入れるMODは、これまでどおり確認なしで入ります。

**署名（任意）**: ECDSA（P-256 / secp256r1）＋ SHA-256。ZIPのルート（`mod.json` と同じ場所）に `signature.json` を置きます。

```json
{ "format": 1, "alg": "ECDSA-P256-SHA256", "publisher": "発行元の名前",
  "publicKey": "公開鍵（SPKI DER の base64）", "signature": "署名（r‖s の64バイトの base64）" }
```

署名するのは、次の文字列（UTF-8）です。MODの全ファイルと id と発行元が、鍵の持ち主のものだと確かめられます。1文字でも変わると不正になります。

```
WAM-MOD-SIGNATURE-1
id: <mod.json の id>
publisher: <発行元の名前>
<各ファイルの SHA-256（16進）>  <ZIP内の相対パス>      ← パスの昇順。signature.json・__MACOSX・「.」で始まるファイルは除く
```

- **署名が不正なとき**（中身の書き換え・公開鍵の差し替え・壊れた署名）は、インストールを止めます。署名がないMODは、これまでどおり入れられます。
- **鍵の持ち主が誰か**は、署名だけでは分かりません。確認ダイアログの「鍵の指紋」を、配布元が公開している値と見比べてください。初めて見る発行元は、チェックを入れると**信頼する発行元**として覚えます。
- **更新の保護**: 前の版に署名があったのに今回はない／鍵が前の版と違うときは、警告を出して確認します（なりすまし・乗っ取り対策）。古い版に戻すときも警告します。
- MOD一覧の「情報」で、チェックサム・署名・指紋・インストール日時を見られます（発行元の信頼もここで外せます）。
- 署名と検証は、ブラウザの `crypto.subtle` を使います。使えない環境（http で開いたときなど）では、チェックサムと署名の確認はできません。

**署名ツール**（`tools/mod-sign.mjs`。Node.js 18 以上と `npm i jszip` が必要）:

```
node tools/mod-sign.mjs keygen mykey                                  # mykey.private.pem（秘密鍵・人に渡さない）と mykey.public.json（公開してよい）
node tools/mod-sign.mjs sign my_mod/ --key mykey.private.pem --publisher "あなたの名前"   # フォルダまたは .zip を署名して my_mod.zip を作る
node tools/mod-sign.mjs verify my_mod.zip                             # 署名と鍵の指紋を確かめる
node tools/mod-sign.mjs hash my_mod.zip                               # ZIPの SHA-256（配布ページに載せる用）
```

**更新の確認**: `mod.json` に `"updateUrl": "https://…/latest.json"` を書くと、MOD一覧に「更新を確認」ボタンが出ます。利用者が押して、問い合わせ先のURLを確認したときだけ、
`{ "version": "1.2.0", "url": "https://…/my_mod.zip", "notes": "変更点", "sha256": "…" }` を読みに行きます（https のみ・Cookie と Referer は送らず・8秒で打ち切り）。
**自動では確認しません。** 新しい版があれば、入手先とSHA-256が表示されるので、ZIPを自分でダウンロードして入れ直します（インストール時の確認で、チェックサムを見比べられます）。確認先は CORS を許可している必要があります。

---

## サンドボックスMOD（isolation）

`mod.json` に `"isolation": "sandbox"` と `"permissions": [...]` を書いたMODは、本体のページとは**別の場所**で動きます。
普通のMODは本体と同じ権限で動くため、権限の確認は「MOD APIの入口」でしか効きません（`window` や `document` を直接触れます）。サンドボックスMODは、ブラウザの仕組みで隔離されます。

```
本体のページ ──(postMessage)── 隔離した iframe（sandbox="allow-scripts"・通信を禁じるCSP）
                                  └─ Worker … MODのコードはここで動く
```

| | サンドボックスMOD |
|---|---|
| 画面（`window` / `document`）・`localStorage`・本体の変数 | **触れません**（Worker の中には存在しません。iframe の origin は `null`） |
| 通信（`fetch` / XHR / WebSocket / `importScripts`） | **ブラウザが止めます**（CSP `default-src 'none'`）。権限 `network` は使えません |
| `eval` / `new Function` | 使えません |
| 無限ループ | Worker だけが固まります。**5秒**応答がなければ、本体がWorkerごと止めます（MOD一覧に「停止」と理由が出ます） |
| MOD APIの呼び出し | 許可リストと権限の確認を通ったものだけ。**戻り値はすべて Promise**で、複製が返ります（本物のオブジェクトは握れません） |
| 1秒あたりのメッセージ | 3000件まで（超えると停止） |

**使えるAPI**: `on` / `once`（戻り値は購読を解除する関数）、`toast` / `setStatus` / `redraw`、図形・レイヤーの読み書き（`getSelected` `getLayers` `getObjectsBy*` `getSceneSnapshot` `addShape` `addObject` `updateObject` `removeObject` `setSelectedPatch` `createLayer` ほか）、
`scene.*` / `physics.*` / `data.*` / `settings.*` / `dialog.*`、`registerFileMenuItem`（`{ id, label, icon, onClick }` の文字だけ。id は MOD名で始める）、`log.*`、`modId` / `apiVersion` / `eventTypes`。
**使えないAPI**: 画面に描く・DOMを渡すもの（`registerUI` `registerTool` `registerBrush` `registerShapeType` `registerThreeRenderer` `getUIArea` `getAsset`）、`blocks.*` と `registerTriggerBlock` / `registerActionBlock`、`libraries.*`。呼ぶと `ModSandboxUnsupported` で拒否されます。
`style` と `assets` は同梱できません（読み込まれません）。

```js
// main.js（Worker の中で動く。window.AnimationApp と書いても同じもの）
const id = AnimationApp.modId;
AnimationApp.on('shapeAdd', async e => {
  const n = ((await AnimationApp.data.get(id, 'count')) || 0) + 1;
  await AnimationApp.data.set(id, 'count', n);
  AnimationApp.toast('ti-plus', n + ' 個目の図形です');
});
AnimationApp.registerFileMenuItem({ id: id + '_reset', label: '数を戻す', icon: 'ti-refresh', onClick: () => AnimationApp.data.set(id, 'count', 0) });
```

> **安全の度合い**: 画面・保存領域・通信・本体の変数から隔離されますが、ブラウザの仕組みを使った対策であり、「絶対に安全」ではありません。
> たとえば WebRTC のように、CSP では止められない通信手段がブラウザにはあります。信頼できないMODは入れないのが基本です。
> 隔離されるのは「サンドボックスMOD」だけで、`isolation` を書かない従来のMODは、これまでどおり本体と同じ場所で動きます。

---

## tabs — 独自のタブ

画面上部のタブ（デザイン / コーディング / テキストエディタ / キャンバス）に、MODが独自のタブを足せます。タブを開くと、画面いっぱいの専用の場所（コンテナ）が出るので、そこに好きな画面を作れます。
権限は `tabs`（`getActive` / `list` は不要、`onChange` は `events`）。権限を宣言したMODは、タブの `id` を MOD名で始めます（`my_mod_notes` など）。

```js
const api = window.AnimationApp;
api.tabs.register({
  id: 'my_mod_notes', title: 'メモ', icon: 'ti-notebook', tooltip: 'この作品のメモ',
  render(container) { container.innerHTML = '<textarea id="t"></textarea>'; },        // 初めて開くときに1回
  onShow(container, info) { /* 開くたびに。info = { id, previous } */ },
  onHide(container) { /* 別のタブへ移るたびに */ }
});
api.tabs.open('my_mod_notes');
api.tabs.onChange(e => console.log(e.previous, '→', e.id));
```

| メソッド | 内容 |
|---|---|
| `register(spec)` | タブを足す。足せたら `true`、同じ `id` がすでにあれば `false`。`id` が不正（英字から始まる半角の英数字・`_`・`-`、64文字以内。組み込みの `design` `coding` `editor` `canvas` は不可）なら `TypeError` |
| `unregister(id)` | **自分が足した**タブを消す。開いていれば、デザインに戻る。消せたら `true` |
| `open(id)` | タブを開く（組み込みのタブも可）。存在しない `id` は `false` |
| `getActive()` | いま開いているタブの `id`（組み込みは `design` / `coding` / `editor` / `canvas`） |
| `list()` | 組み込みと独自のタブの一覧 `[{ id, title, icon, builtin, owner, active }]` |
| `onChange(fn)` | タブが切り替わったとき `fn({ id, previous })`。解除する関数を返す（`api.on('tabChange', fn)` と同じ） |
| `getContainer(id)` | **自分が足した**タブの画面（DOM）。他のMODのタブは `null` |

`register` の項目: `id`（必須）・`title`（30文字まで。省略は `id`）・`icon`（Tabler Icons の名前。`ti-star` など。省略は `ti-puzzle`）・`tooltip`・`after`（このタブの後ろに並べる。組み込みか独自のタブの `id`。省略は一番後ろ）・`render` / `onShow` / `onHide`。

- 独自のタブを開いている間は、デザイン画面のショートカット（削除・ツール切り替えなど）は効きません（コーディングやキャンバスと同じ）。
- `render` / `onShow` / `onHide` の例外は本体に波及せず、MODのエラーとして数えられます。
- MODが停止したとき、または `tabs` の権限が外されたときは、そのMODのタブは消えます。
- サンドボックスMODでは使えません。
- サンプル: `mod-samples/tab_notes`（メモタブ。`api.data` に保存し、元に戻す／やり直すにも追従します）。

---

## ユーティリティ

```js
api.toast("ti-check", "完了しました");   // トースト通知
api.setStatus("処理中...");              // ステータスバー

const bounds = api.getBounds(shape);    // → { x, y, w, h }
const center = api.getCenter(shape);    // → { x, y }

const snapshot = api.getSceneSnapshot();
// → { width, height, bg, fps, shapes[] }
```

---

## getObjectsByLayer(layerId) / getObjectsByEngine(engine)

```js
// 特定レイヤーの全オブジェクト（エンジン問わず）
api.getObjectsByLayer("layer-1");

// 特定エンジンの全オブジェクト
api.getObjectsByEngine("threejs");
```

---

## getAsset(modId, path)

ZIP形式でインストールしたMODに同梱したアセット（画像など）の Blob URL を取得します。

```js
const url = api.getAsset("my_mod", "assets/icon.png");
img.src = url;
```

MODの実行コード内（`main.js`）では、`__assets["assets/icon.png"]` で直接参照する方が簡単です。
`getAsset` は他のMODのアセットを参照したい場合や、`modId` を動的に扱いたい場合に使います。

---

## libraries — 外部ライブラリの読み込み

MODが Three.js や物理演算エンジンなど、外部ライブラリをCDN等から読み込むための唯一の窓口です。
テキストエディタやAI生成コードから外部URLへ直接 `<script>` を差し込むことはできない仕組みになっており、
読み込みは必ずこの `api.libraries` を経由します。

```js
// 宣言 + 即読み込み（Promiseで本体が返る）
const THREE = await api.libraries.load({
  id: "three",              // 省略時は name を使う
  name: "Three.js",
  type: "script",           // "script"(既定・UMDグローバル) | "module"(ES Module)
  url: "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js",
  globalName: "THREE"       // type: "script" のとき、読み込み後に window から取り出す変数名
});

// 「使えるようにだけしておく」宣言のみ（即読み込みしない）
api.libraries.declare("cannon", {
  name: "Cannon-es",
  type: "module",
  url: "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js"
});

// 登録済みか確認してから取得（初回のみ読み込み、以降はキャッシュを返す）
if (api.libraries.has("cannon")) {
  const CANNON = await api.libraries.get("cannon");
}

// 登録済み一覧
api.libraries.list();
// → [{ id, name, description, source, globalName }, ...]
```

`load` に渡す `opts.load` にカスタム関数を指定すると、UMD以外の特殊な読み込み処理
（グローバル変数名が動的に決まる場合など）にも対応できます。`mod.json` の
`libraries` フィールドで宣言した内容も、内部的にはこの `declare()` と同じ扱いになります。
