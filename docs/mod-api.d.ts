// Motion Loom MOD API 型定義（window.AnimationApp）
// 使い方: MOD のフォルダに置き、tsconfig の "include" か、ファイル先頭の
//   /// <reference path="mod-api.d.ts" />
// で読み込むと、エディターの補完と型チェックが効きます。
// 詳細は docs/MOD_API_REFERENCE.md を参照してください。
//
// MOD の main.js の実行中に受け取る `window.AnimationApp` は「そのMOD専用の窓口」で、
// `modId` / `log` が増え、`blocks` / `settings` は modId が自動で入ります。この型はその窓口の形です。
// （窓口を通さない本物の settings は `settings.get(modId, key)` のように modId が最初の引数です。）

// ───────────── 共通の型 ─────────────

/** mod.json の `permissions` に書ける権限 */
type ModPermission =
  | "ui" | "shapes.read" | "shapes.write" | "blocks" | "physics"
  | "data" | "data.others" | "events" | "network" | "tabs";

/** mod.json（MOD の宣言ファイル） */
interface ModManifest {
  /** 英数字・`_` `-` `.` のみ（英数字から始め64文字以内） */
  id: string;
  name?: string;
  version?: string;
  description?: string;
  /** 読み込む JS（ZIP 内の相対パス） */
  scripts?: string[];
  /** 読み込む CSS（ZIP 内の相対パス） */
  styles?: string[];
  /** 必要な MOD API のバージョン範囲（例: ">=1.2", "^1.0"） */
  apiVersion?: string;
  /** 使う操作の宣言。書いたMODだけ権限チェックと名前空間の確認が効く */
  permissions?: ModPermission[];
  /** 依存するMOD。`{ id: 範囲 }` または id の配列 */
  dependencies?: Record<string, string> | string[];
  /** `"sandbox"` で、本体から隔離された場所（iframe の中の Worker）で動く。`permissions` が必須で `network` は使えない。API の戻り値はすべて Promise になり、画面を描くAPI・blocks・libraries は使えない */
  isolation?: "sandbox";
  /** 更新の確認先（https）。MOD一覧の「更新を確認」で、利用者が押したときだけ `{ version, url?, notes?, sha256? }` を読みに行く */
  updateUrl?: string;
  /** 外部ライブラリの宣言（`libraries.declare` と同じ扱い） */
  libraries?: Record<string, ModLibraryOptions> | (ModLibraryOptions & { id: string })[];
}

/** 図形（キャンバス上のオブジェクト）。type ごとに独自の項目が増えるので添字付き */
interface ModShape {
  id: string;
  type: string;
  name?: string;
  x?: number; y?: number; w?: number; h?: number;
  /** CSS color */
  color?: string;
  /** 線の太さ */
  sw?: number;
  /** 不透明度 0-100 */
  opa?: number;
  /** 破線パターン 例: "5,3" */
  dash?: string;
  fill?: boolean;
  /** 回転（度） */
  rot?: number;
  hidden?: boolean;
  /** 省略時 "canvas2d" */
  engine?: "canvas2d" | "threejs" | (string & {});
  layerId?: string;
  groupId?: string;
  modId?: string;
  [key: string]: any;
}

/** 追加する図形（id は自動で付く） */
type ModShapeInput = Omit<ModShape, "id"> & { id?: string };

interface ModPoint { x: number; y: number }
interface ModRect { x: number; y: number; w: number; h: number }

/** レイヤー */
interface ModLayer {
  id: string;
  name: string;
  type: "normal" | "folder" | (string & {});
  parentId?: string | null;
  color?: string;
  visible: boolean;
  locked: boolean;
  /** 0.0-1.0 */
  opacity: number;
  /** globalCompositeOperation */
  blendMode: string;
  collapsed?: boolean;
  [key: string]: any;
}

interface ModLayerOptions {
  /** 省略時 "New Layer" */
  name?: string;
  type?: "normal" | "folder";
  /** フォルダ内に入れるときの親フォルダ id */
  parentId?: string | null;
  color?: string;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  blendMode?: string;
}

/** 図形を指す指定: 図形・id・それらの配列・判定関数 */
type ModTargets = ModShape | string | (ModShape | string)[] | ((shape: ModShape) => boolean);

// ───────────── 登録系の spec ─────────────

interface ModInfoInput {
  /** 必須。ユニークな識別子 */
  id: string;
  name?: string;
  version?: string;
  description?: string;
  [key: string]: any;
}

interface ModToolSpec {
  id: string;
  /** ボタンの title */
  name?: string;
  /** ボタン内 HTML（絵文字・HTML 可） */
  icon?: string;
  [key: string]: any;
}

/** ブラシが受け取る opts。ストローク中は preview: true、確定後は保存された図形そのもの */
interface ModBrushOptions {
  color?: string; sw?: number; opa?: number; preview?: boolean;
  [key: string]: any;
}

interface ModBrushSpec {
  id: string;
  name?: string;
  icon?: string;
  /** 必須。ストロークの全ポイントを毎回受け取って描画する */
  draw(ctx: CanvasRenderingContext2D, points: ModPoint[], opts: ModBrushOptions): void;
  /** 任意。レイヤーパネルのサムネイル用 SVG 文字列 */
  toSVG?(shape: ModShape): string;
  [key: string]: any;
}

type ModResizeHandle = "se" | "sw" | "ne" | "nw" | "n" | "s" | "e" | "w";

/** toHTML / css / mount に渡される情報 */
interface ModShapeInfo { id: string; cls: string; width: number; height: number; }
interface ModShapeSvgInfo extends ModShapeInfo { x: number; y: number; w: number; h: number; cx: number; cy: number; }

/**
 * registerShapeType の renderer（draw のみ必須）。
 * プレビュー・書き出しには toHTML → toSVG の順で最初にあるものが使われ、どちらも無いと draw() の見た目が画像で出る（動かない）。
 */
interface ModShapeRenderer {
  draw(ctx: CanvasRenderingContext2D, shape: ModShape): void;
  getBounds?(shape: ModShape): ModRect;
  getCenter?(shape: ModShape): ModPoint;
  move?(shape: ModShape, dx: number, dy: number): void;
  resize?(shape: ModShape, handle: ModResizeHandle, start: any, nx: number, ny: number, nw: number, nh: number): void;
  /** プレビュー・HTML書き出し用: 図形の中身を HTML で返す（枠いっぱいに広がる。動かすときはこれ） */
  toHTML?(shape: ModShape, info: ModShapeInfo): string;
  /** プレビュー・HTML書き出し用: SVG の断片を返す。座標は図形の中心が原点 */
  toSVG?(shape: ModShape, info: ModShapeSvgInfo): string;
  /** 図形用の CSS（@keyframes など）を返す。selector は ".el-<id>"。書き出しにも入る */
  css?(shape: ModShape, selector: string): string;
  /**
   * 要素ができたあとに1回呼ばれる。書き出しページには「この関数のソースだけ」が入るので、
   * MOD の外の変数・関数・AnimationApp は使えない（自己完結させる）。
   */
  mount?(el: HTMLElement, shape: ModShape, info: ModShapeInfo): void;
  [key: string]: any;
}

type ModUIPosition = "top" | "right" | "bottom" | "left" | "editor-top";

interface ModUISpec {
  id: string;
  position: ModUIPosition;
  title?: string;
  html?: string;
  render?(wrap: HTMLElement, api: AnimationAppApi): void;
  onMount?(wrap: HTMLElement, api: AnimationAppApi): void;
  [key: string]: any;
}

interface ModFileMenuItemSpec {
  id: string;
  label: string;
  /** Tabler Icons のクラス名（例 "ti-download"） */
  icon?: string;
  onClick(api: AnimationAppApi): void;
}

interface ModThreeRendererCallbacks {
  onLayerVisibility?(layerId: string, visible: boolean): void;
  onLayerLock?(layerId: string, locked: boolean): void;
  onObjectHidden?(objectId: string, hidden: boolean, shape: ModShape): void;
}

/** コーディングタブ（Blockly）のブロックの部品 */
type ModBlockPart =
  | string
  | { el: string }
  | { num: string; def?: number; min?: number; max?: number; step?: number }
  | { menu: string; options: ([string, string] | { value: string; label: string } | string)[]; def?: string }
  | { text: string; def?: string }
  | { checkbox: string; def?: boolean }
  | { value: string; check?: string | string[] | null }
  | { statement: string };

type ModTriggerType =
  | "click" | "dblclick" | "hover" | "press" | "inview" | "load" | "key" | "scroll"
  | "scrollpage" | "scrollany" | "timer" | "scrollview" | "scrollprogress";
type ModToggleMode = "once" | "hold" | "toggle" | "scrub";
type ModActionType =
  | "scale" | "fade" | "move" | "slide" | "rotate" | "show" | "hide" | "skew" | "flip"
  | "stretch" | "blur" | "brightness" | "grayscale" | "saturate" | "hue" | "glow" | "pulse"
  | "spin" | "float" | "shake" | "swing" | "blink" | "bounce" | "path";

/** registerTriggerBlock の spec */
interface ModTriggerBlockSpec {
  /** 必須。既存のトリガー種別 */
  trigger: ModTriggerType;
  /** 必須 */
  toggleMode: ModToggleMode;
  parts: ModBlockPart[];
  tooltip?: string;
  [key: string]: any;
}

/** registerActionBlock の spec（toParams か toActions のどちらかが必須） */
interface ModActionBlockSpec {
  /** 必須。既存のアクション種別 */
  action: ModActionType;
  category?: "action" | "entrance" | "exit" | "loop";
  /** 時間欄の既定値（秒） */
  duration?: number;
  parts: ModBlockPart[];
  tooltip?: string;
  toParams?(block: any): Record<string, any>;
  toActions?(block: any): { type: ModActionType; params?: Record<string, any> }[];
  [key: string]: any;
}

/** blocks の code / wrap に渡るコンテキスト */
interface ModBlockCodeContext {
  field(name: string): string;
  number(name: string): number;
  checked(name: string): boolean;
  /** 穴につながった値の JS（無ければ defaultValue） */
  value(name: string, defaultValue?: string | number | boolean | null): string;
  statements(name: string): string;
  /** 図形項目の CSS セレクタ */
  selector(name: string): string;
  json(value: unknown): string;
  block: any;
  /** event 用の wrap でのみ: 下につながった処理の JS */
  body: string;
}

interface ModBlockCategorySpec {
  name: string;
  /** 色相 0-360 */
  colour?: number;
}

type ModBlockKind = "action" | "value" | "condition" | "event";

interface ModBlockSpec {
  kind: ModBlockKind;
  parts: ModBlockPart[];
  /** registerCategory のid。省略すると「MOD: ＜MOD名＞」。event は常に「トリガー」 */
  category?: string;
  /** value の型。"Number" / "String" / "Boolean" / null / 独自の型名 */
  output?: "Number" | "String" | "Boolean" | null | (string & {});
  /** action は文、value/condition は式（await 不可）を返す */
  code?(c: ModBlockCodeContext): string;
  /** event 用。c.body を包んで待ち受けコードを返す */
  wrap?(c: ModBlockCodeContext): string;
  /** 生成コードが使う補助関数（文字列）。書き出し先に同梱される */
  runtime?: string;
  colour?: number;
  tooltip?: string;
  [key: string]: any;
}

interface ModBlockInfo {
  type: string;
  modId: string | null;
  kind: ModBlockKind;
  category: string | null;
  output: string | null;
}

interface ModBlockCategoryInfo { id: string; name: string; colour?: number; modId?: string | null; [key: string]: any }

// ───────────── イベント ─────────────

/** on / off / once のイベント名 → 受け取る値 */
interface ModEventMap {
  projectNew: { type: "projectNew"; width: number; height: number };
  projectLoad: { type: "projectLoad"; name: string };
  projectSave: { type: "projectSave"; name: string };
  shapeAdd: { type: "shapeAdd"; id: string; shape: ModShape };
  shapeChange: { type: "shapeChange"; id: string; shape: ModShape; changed: string[] };
  shapeRemove: { type: "shapeRemove"; id: string; shape: ModShape };
  selectionChange: { type: "selectionChange"; selected: string | null; ids: string[] };
  previewStart: { type: "previewStart" };
  previewStop: { type: "previewStop" };
  exportStart: { type: "exportStart"; format: string };
  exportEnd: { type: "exportEnd"; format: string; ok: boolean; name?: string; error?: string };
  modEnable: { type: "modEnable"; id: string; reason: "toggle" | "uninstall" };
  modDisable: { type: "modDisable"; id: string; reason: "toggle" | "uninstall" };
  /** `api.data` の中身が変わった（`key` はまとめて変えたとき null。`source: "undo"` は元に戻す／やり直す） */
  /** タブが切り替わった（組み込みのタブも含む。`id` は開いたタブ、`previous` は離れたタブ） */
  tabChange: { type: "tabChange"; id: string; previous: string };
  dataChange: { type: "dataChange"; modId: string; key: string | null; source: "set" | "setAll" | "remove" | "clear" | "undo" };
}
type ModEventType = keyof ModEventMap;

/** physics.on のイベント名 → detail */
interface ModPhysicsEventMap {
  collision: { other?: string; speed: number; energy: number; [key: string]: any };
  cracked: Record<string, any>;
  chipped: Record<string, any>;
  broken: Record<string, any>;
  health: { health: number; percent: number; [key: string]: any };
  repaired: Record<string, any>;
  cut: Record<string, any>;
  grab: Record<string, any>;
  release: Record<string, any>;
}
type ModPhysicsEventType = keyof ModPhysicsEventMap;

/** physics.on のハンドラーに渡る値 */
type ModPhysicsEvent<T extends ModPhysicsEventType = ModPhysicsEventType> = {
  [K in T]: { type: K; id: string; cls: string; detail: ModPhysicsEventMap[K] };
}[T];

/** physics の target: 図形・図形の id・"el-<id>" */
type ModPhysicsTarget = ModShape | string;

interface ModPhysicsBody {
  id: string;
  cls: string;
  x: number; y: number; angle: number;
  vx: number; vy: number; spin: number;
  mass: number;
  fixed: boolean;
  sleeping: boolean;
  broken: boolean;
  health: number;
  maxHealth: number;
  vertexCount?: number;
  [key: string]: any;
}

interface ModPhysicsInfo {
  simTime: number; simSteps: number; debris: number; links: number; awake: number; bodyCount: number;
}

// ───────────── settings / dialog ─────────────

type ModSettingFieldType = "boolean" | "number" | "range" | "string" | "select" | "color";

interface ModSettingOption { value: string | number | boolean; label?: string }

/** 設定項目・入力フォームの 1 項目 */
interface ModSettingField {
  /** 保存名（`__proto__` などは不可） */
  key: string;
  /** 省略時は default の型から決まる（boolean / number / string） */
  type?: ModSettingFieldType;
  label?: string;
  description?: string;
  default?: string | number | boolean;
  /** number / range */
  min?: number; max?: number; step?: number;
  /** select（1つ以上必須） */
  options?: (string | number | ModSettingOption)[];
  /** string の最大長（既定 1000、上限 10000） */
  maxLength?: number;
}

type ModSettingValue = string | number | boolean;
type ModSettingValues = Record<string, any>;

interface ModSettingChange { key: string; value: any; oldValue: any; modId: string }

/** MOD 向けの settings（modId は自動）。本物の `AnimationApp.settings` は各メソッドの最初の引数が modId */
interface ModSettingsApi {
  /** 設定項目を宣言する。項目数を返す。MOD 一覧に「設定」ボタンが出る */
  declare(schema: ModSettingField[] | { title?: string; fields: ModSettingField[] }, opts?: { title?: string }): number;
  /** 宣言済みか */
  has(): boolean;
  /** 宣言した項目のコピー（無ければ null） */
  getSchema(): ModSettingField[] | null;
  /** 値を取る。未保存なら宣言した既定値 */
  get<T = any>(key: string): T;
  getAll(): ModSettingValues;
  /** 値を保存する（宣言済みなら型と範囲に丸められる）。保存された値を返す */
  set<T = any>(key: string, value: T): T;
  /** 既定値に戻す。key 省略で全部 */
  reset(key?: string): void;
  /** 変更の購読。解除関数を返す */
  onChange(fn: (e: ModSettingChange) => void): () => void;
  /** 設定ダイアログを開く。OKなら保存して値を返し、キャンセルは null */
  open(): Promise<ModSettingValues | null>;
}

interface ModAlertOptions { title?: string; message?: string }
interface ModConfirmOptions { title?: string; message?: string; okLabel?: string; cancelLabel?: string; danger?: boolean }
interface ModPromptOptions { title?: string; message?: string; value?: string; placeholder?: string; okLabel?: string }
interface ModFormOptions {
  title?: string;
  message?: string;
  /** 1つ以上必須。settings.declare と同じ書き方 */
  fields: ModSettingField[];
  /** 初期値 */
  values?: ModSettingValues;
  okLabel?: string;
}

/** window.alert などの代わりに使うダイアログ（権限: ui） */
interface ModDialogApi {
  /** 文字列だけ渡してもよい */
  alert(opts: string | ModAlertOptions): Promise<void>;
  /** OK で true */
  confirm(opts: string | ModConfirmOptions): Promise<boolean>;
  /** 入力文字列。キャンセルは null */
  prompt(opts: string | ModPromptOptions): Promise<string | null>;
  /** 入力フォーム。OKなら {key: value}、キャンセルは null */
  form(opts: ModFormOptions): Promise<ModSettingValues | null>;
}

// ───────────── data / scene / blocks / libraries / physics ─────────────

interface ModMigrationSpec {
  /** 今のデータ形式のバージョン（1以上の整数） */
  version: number;
  migrate(data: any, fromVersion: number): any;
}

type ModDataStatus = "ok" | "needsMigration" | "newer" | "missingMod" | "none";

/** MOD 専用データ（.mlc の modData に保存）。権限: data（他のMODは data.others）。値は JSON にできるものだけ・1MODあたり1MB */
interface ModDataApi {
  /** 元に戻せる変更になる（同じキーの連続は1回にまとまる）。`{ undo: false }` で履歴に積まない */
  set(modId: string, key: string, value: unknown, opts?: ModDataOptions): void;
  setAll(modId: string, obj: Record<string, unknown>, opts?: ModDataOptions): void;
  /** コピーを返す。key 省略でそのMODの全データ */
  get<T = any>(modId: string, key?: string, fallback?: T): T;
  remove(modId: string, key: string, opts?: ModDataOptions): boolean;
  clear(modId: string, opts?: ModDataOptions): boolean;
  has(modId: string, key?: string): boolean;
  /** データのあるMODの id 一覧 */
  list(): string[];
  /** 保存済みデータが古ければすぐ migrate を呼ぶ */
  registerMigration(modId: string, spec: ModMigrationSpec): void;
  getVersion(modId: string): number | undefined;
  status(modId: string): ModDataStatus;
  /** この作品が必要とするのに入っていないMODの id */
  getMissingMods(): string[];
}

/** scene.find の検索条件 */
interface ModSceneQuery {
  type?: string;
  types?: string[];
  name?: string | RegExp;
  nameIncludes?: string;
  layerId?: string;
  groupId?: string;
  modId?: string;
  engine?: string;
  hidden?: boolean;
  selected?: boolean;
  where?(shape: ModShape): boolean;
}

interface ModLayerPatch {
  name?: string; color?: string; visible?: boolean; locked?: boolean;
  opacity?: number; blendMode?: string; collapsed?: boolean;
}

/** 図形・レイヤーの一括操作。読み取りは shapes.read、変更は shapes.write */
interface ModSceneApi {
  /** 複数の操作を1回のUndoにまとめる。例外なら全部元に戻る。Promise は待たない */
  transaction<T>(fn: () => T, label?: string): T;
  find(query?: ModSceneQuery): ModShape[];
  get(idOrShape: string | ModShape): ModShape | null;
  /** 追加した図形の配列を返す */
  add(shapes: ModShapeInput | ModShapeInput[]): ModShape[];
  update(targets: ModTargets, patch: Partial<ModShape> | ((shape: ModShape) => Partial<ModShape>)): ModShape[];
  /** 削除した件数を返す */
  remove(targets: ModTargets): number;
  move(targets: ModTargets, dx: number, dy: number): ModShape[];
  duplicate(targets: ModTargets, opts?: { dx?: number; dy?: number; layerId?: string }): ModShape[];
  /** 2個以上でグループ化し groupId を返す（足りなければ null） */
  /** 2個以上をグループ化して groupId を返す。name を渡すとグループに名前が付く（ブロックの図形選びなどに表示される）。 */
  group(targets: ModTargets, name?: string): string | null;
  /** 解除した件数を返す。groupId も渡せる */
  ungroup(targetsOrGroupId: ModTargets): number;
  getGroupMembers(groupId: string): ModShape[];
  getSelection(): ModShape[];
  select(targets: ModTargets): ModShape[];
  /** 図形を別のレイヤーへ（フォルダは不可） */
  moveToLayer(targets: ModTargets, layerId: string): ModShape[];
  updateLayer(layerId: string, patch: ModLayerPatch): ModLayer | null;
  /** to: 並び順（0 = いちばん下）、parentId: フォルダへの出し入れ（null で外へ） */
  moveLayer(layerId: string, opts: { to?: number; parentId?: string | null }): boolean;
}

/** コーディングタブのブロック追加（権限: blocks）。MOD 向けは modId 自動 */
interface ModBlocksApi {
  /** カテゴリを登録（colour は色相 0-360）。登録できたら true */
  registerCategory(id: string, spec: ModBlockCategorySpec): boolean;
  /** ブロックを登録。重複や不正は警告して false */
  register(type: string, spec: ModBlockSpec): boolean;
  /** 実行時の補助コードだけを追加 */
  addRuntime(code: string): boolean;
  list(filter?: { modId?: string; kind?: ModBlockKind; category?: string }): ModBlockInfo[];
  get(type: string): ModBlockInfo | null;
  listCategories(): ModBlockCategoryInfo[];
  /** 他のMODのブロック登録も含めて待てる。解除関数を返す */
  onRegister(fn: (info: ModBlockInfo) => void): () => void;
}

interface ModLibraryOptions {
  /** 省略時は name */
  id?: string;
  name?: string;
  description?: string;
  /** "script"（UMD, 既定）または "module"（ES Module） */
  type?: "script" | "module";
  url?: string;
  /** type: "script" のとき、読み込み後に window から取り出す変数名 */
  globalName?: string;
  /** UMD 以外の特殊な読み込み処理 */
  load?(): any;
  source?: string;
}

interface ModLibraryInfo { id: string; name?: string; description?: string; source?: string; globalName?: string | null }

/** 外部ライブラリの読み込み窓口。load / declare / get は権限 network、has / list は不要 */
interface ModLibrariesApi {
  /** 宣言して即読み込み */
  load<T = any>(opts: ModLibraryOptions): Promise<T>;
  /** 使えるようにだけしておく */
  declare(id: string, opts?: ModLibraryOptions): void;
  /** 初回のみ読み込み、以降はキャッシュ */
  get<T = any>(id: string): Promise<T>;
  has(id: string): boolean;
  list(): ModLibraryInfo[];
}

/** 物理演算（キャンバスタブで動いている間だけ有効。動いていないと false / null / [] を返す。権限: physics） */
interface ModPhysicsApi {
  isRunning(): boolean;
  /** イベント名の一覧 */
  readonly events: ModPhysicsEventType[];
  getInfo(): ModPhysicsInfo | null;
  getBody(target: ModPhysicsTarget): ModPhysicsBody | null;
  getBodies(): ModPhysicsBody[];
  /** ブロックと同じ命令名で実行 */
  command(action: string, target?: ModPhysicsTarget | null, x?: number | string, y?: number, other?: ModPhysicsTarget): boolean;
  /** px/秒（固定中は無効） */
  setVelocity(t: ModPhysicsTarget, vx: number, vy: number): boolean;
  addVelocity(t: ModPhysicsTarget, vx: number, vy: number): boolean;
  applyForce(t: ModPhysicsTarget, fx: number, fy: number): boolean;
  applyTorque(t: ModPhysicsTarget, torque: number): boolean;
  /** 度/秒 */
  setAngularVelocity(t: ModPhysicsTarget, degPerSec: number): boolean;
  fix(t: ModPhysicsTarget): boolean;
  release(t: ModPhysicsTarget): boolean;
  reset(t: ModPhysicsTarget): boolean;
  setLock(t: ModPhysicsTarget, mode: "free" | "norot" | "h" | "v" | "pin"): boolean;
  setGravity(x: number, y: number): boolean;
  pause(): boolean;
  resume(): boolean;
  setMaterial(t: ModPhysicsTarget, kind: string): boolean;
  setMass(t: ModPhysicsTarget, mass: number): boolean;
  setDurability(t: ModPhysicsTarget, value: number): boolean;
  damage(t: ModPhysicsTarget, amount: number): boolean;
  heal(t: ModPhysicsTarget, amount: number): boolean;
  repair(t: ModPhysicsTarget): boolean;
  crack(t: ModPhysicsTarget): boolean;
  shatter(t: ModPhysicsTarget): boolean;
  explode(t: ModPhysicsTarget, radius: number, power: number): boolean;
  makeDraggable(t: ModPhysicsTarget): boolean;
  connectSpring(a: ModPhysicsTarget, b: ModPhysicsTarget, stiffness: number, length: number): boolean;
  connectRope(a: ModPhysicsTarget, b: ModPhysicsTarget, length: number, slack: number): boolean;
  unlink(t: ModPhysicsTarget): boolean;
  /** position: ロープ上の位置（%）。省略時 50 */
  cutRope(a: ModPhysicsTarget, b: ModPhysicsTarget, position?: number): boolean;
  /** 物理イベントの購読（権限: events）。解除関数を返す */
  on<T extends ModPhysicsEventType>(type: T, handler: (e: ModPhysicsEvent<T>) => void, opts?: { target?: ModPhysicsTarget }): () => void;
}

// ───────────── ログ・情報 ─────────────

/** MOD 専用ログ（直近200件、1秒100件まで） */
interface ModLogApi {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug(...args: unknown[]): void;
}

interface ModLogEntry { t: number; level: "info" | "warn" | "error" | "debug" | (string & {}); msg: string }

/** 独自のタブの定義（`tabs.register`）。id は MOD名で始める（権限を宣言したMODのみ） */
interface ModTabSpec {
  /** 英字から始まる半角の英数字・`_`・`-`、64文字以内。組み込みの "design" "coding" "editor" "canvas" は使えない */
  id: string;
  title?: string;
  /** Tabler Icons の名前（例: "ti-star"）。省略は "ti-puzzle" */
  icon?: string;
  tooltip?: string;
  /** このタブの後ろに並べる（組み込み・独自のタブの id）。省略は一番後ろ */
  after?: string;
  /** 初めて開くときに1回。container に画面を作る */
  render?(container: HTMLElement): void;
  /** 開くたびに */
  onShow?(container: HTMLElement, info: { id: string; previous: string }): void;
  /** 別のタブへ移るたびに */
  onHide?(container: HTMLElement): void;
}

interface ModTabInfo {
  id: string;
  title: string;
  icon: string;
  /** 組み込みのタブ（"design" "coding" "editor" "canvas"）か */
  builtin: boolean;
  /** 足したMODの id（組み込みは ""） */
  owner: string;
  active: boolean;
}

/** タブ。権限: tabs（`getActive` / `list` は不要、`onChange` は events） */
interface ModTabsApi {
  /** 新しいタブを足す。同じ id がすでにあれば false */
  register(spec: ModTabSpec): boolean;
  /** 自分が足したタブを消す（開いていればデザインに戻る） */
  unregister(id: string): boolean;
  /** タブを開く（組み込みのタブも可）。存在しない id は false */
  open(id: string): boolean;
  getActive(): string;
  list(): ModTabInfo[];
  /** タブが切り替わったとき。解除する関数を返す */
  onChange(fn: (e: { id: string; previous: string }) => void): () => void;
  /** 自分が足したタブの画面（DOM）。他のMODのタブは null */
  getContainer(id: string): HTMLElement | null;
}

interface ModDataOptions {
  /** false なら Undo の履歴に積まない（MODの内部状態など） */
  undo?: boolean;
}

interface ModInfoResult {
  id: string;
  strict: boolean;
  /** いま使える権限（利用者が外したものを除く） */
  permissions: ModPermission[];
  /** mod.json で宣言した権限 */
  declaredPermissions: ModPermission[];
  /** 権限を確認する対象か（宣言したMOD、または利用者が権限を絞ったMOD） */
  restricted: boolean;
  suspended: boolean;
  reason?: string;
  errorCount: number;
  logCount: number;
}

interface ModSceneSnapshot { width: number; height: number; bg: string; fps: number; shapes: ModShape[] }

// ───────────── 本体 ─────────────

interface AnimationAppApi {
  /** 本体のバージョン文字列 */
  readonly version: string;
  /** MOD API のバージョン（例 "1.5.0"）。mod.json の apiVersion と照合される */
  readonly apiVersion: string;
  /** そのMODの id（MOD 向けの窓口でのみ） */
  readonly modId: string;
  /** そのMOD専用のログ（MOD 向けの窓口でのみ） */
  readonly log: ModLogApi;
  /** 使えるイベント名の一覧 */
  readonly eventTypes: ModEventType[];
  /** いま選ばれているMODツール（無ければ null / undefined） */
  activeModTool?: ModToolSpec | null;
  /** 登録済みのカスタム図形レンダラー（type → renderer） */
  readonly customRenderers: Record<string, ModShapeRenderer>;
  /** 登録済みのカスタムブラシ（id → brush） */
  readonly customBrushes: Record<string, ModBrushSpec>;
  /** UI 領域に追加された要素 */
  readonly customUIPanels: Record<string, any>;

  /** MOD を登録する。main.js の先頭で呼ぶ */
  registerMod(mod: ModInfoInput): void;
  /** 右パネルにツールボタンを追加 @permission ui */
  registerTool(tool: ModToolSpec): void;
  /** カスタムブラシを登録 @permission ui */
  registerBrush(brush: ModBrushSpec): void;
  /** カスタム図形タイプを登録 @permission shapes.write */
  registerShapeType(type: string, renderer: ModShapeRenderer): void;
  /** パネルエリアにカスタム UI を追加 @permission ui */
  registerUI(ui: ModUISpec): void;
  /** ファイルメニューに項目を追加 @permission ui */
  registerFileMenuItem(item: ModFileMenuItemSpec): void;
  /** UI 領域の DOM 要素を取得 @permission ui */
  getUIArea(position: ModUIPosition): HTMLElement | null;
  /** Three.js レンダラーの状態通知を登録 @permission shapes.write */
  registerThreeRenderer(callbacks: ModThreeRendererCallbacks): void;
  /** 独自のトリガーブロックを追加。登録できたら true @permission blocks */
  registerTriggerBlock(type: string, spec: ModTriggerBlockSpec): boolean;
  /** 独自のアクションブロックを追加。登録できたら true @permission blocks */
  registerActionBlock(type: string, spec: ModActionBlockSpec): boolean;

  /** 図形を追加（アクティブレイヤーへ） @permission shapes.write */
  addShape(shape: ModShapeInput): ModShape;
  /** 非 Canvas2D エンジンのオブジェクトを追加 @permission shapes.write */
  addObject(obj: ModShapeInput): ModShape;
  /** @permission shapes.write */
  updateObject(id: string, patch: Partial<ModShape>): void;
  /** @permission shapes.write */
  removeObject(id: string): void;
  /** 選択中の図形。未選択は null @permission shapes.read */
  getSelected(): ModShape | null;
  /** 選択中の図形のプロパティを更新 @permission shapes.write */
  setSelectedPatch(patch: Partial<ModShape>): void;
  /** キャンバスを再描画 */
  redraw(): void;
  /** レイヤーを作って返す（アクティブになる） @permission shapes.write */
  createLayer(options?: ModLayerOptions): ModLayer;
  /** @permission shapes.read */
  getLayers(): ModLayer[];
  /** フォルダの継承も考慮 @permission shapes.read */
  isLayerVisible(layerId: string): boolean;
  /** @permission shapes.read */
  isLayerLocked(layerId: string): boolean;
  /** @permission shapes.read */
  getObjectsByLayer(layerId: string): ModShape[];
  /** @permission shapes.read */
  getObjectsByEngine(engine: string): ModShape[];
  /** @permission shapes.read */
  getSceneSnapshot(): ModSceneSnapshot;
  getBounds(shape: ModShape): ModRect;
  getCenter(shape: ModShape): ModPoint;
  /** MODに同梱したアセットの Blob URL */
  getAsset(modId: string, path: string): string | null;

  /** トースト通知（icon は Tabler Icons のクラス名） */
  toast(icon: string, message: string, kind?: string): void;
  /** ステータスバーの文言 */
  setStatus(message: string): void;

  /** ライフサイクルイベントの購読。解除関数を返す @permission events */
  on<T extends ModEventType>(type: T, handler: (e: ModEventMap[T]) => void): () => void;
  /** @permission events */
  off<T extends ModEventType>(type: T, handler: (e: ModEventMap[T]) => void): void;
  /** 1回だけ受け取る @permission events */
  once<T extends ModEventType>(type: T, handler: (e: ModEventMap[T]) => void): () => void;

  /** 物理演算 @permission physics */
  readonly physics: ModPhysicsApi;
  /** MOD 専用データ @permission data */
  readonly data: ModDataApi;
  /** 図形・レイヤーの一括操作 */
  readonly scene: ModSceneApi;
  /** ブロック・JS生成の追加 @permission blocks */
  readonly blocks: ModBlocksApi;
  /** MOD の設定（modId は自動。素の AnimationApp.settings は最初の引数が modId） */
  readonly settings: ModSettingsApi;
  /** アプリのデザインのダイアログ @permission ui */
  readonly dialog: ModDialogApi;
  /** 画面上部の独自のタブ @permission tabs */
  readonly tabs: ModTabsApi;
  /** 外部ライブラリの読み込み @permission network */
  readonly libraries: ModLibrariesApi;

  /** 登録されている MOD の id 一覧 */
  listMods(): string[];
  /** MOD の権限・停止状態・エラー数 */
  getModInfo(modId: string): ModInfoResult | null;
  /** MOD 専用ログのコピー */
  getModLogs(modId: string): ModLogEntry[];
}

interface Window { AnimationApp: AnimationAppApi }

/** MOD の main.js から参照する本体 API */
declare const AnimationApp: AnimationAppApi;
/** ZIP MOD に同梱したファイル（パス → Blob URL） */
declare const __assets: Record<string, string>;
/** このMODの id */
declare const __modId: string;
