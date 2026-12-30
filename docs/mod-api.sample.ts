/// <reference path="mod-api.d.ts" />
const api = window.AnimationApp;
api.registerMod({ id: "my_mod", name: "My MOD", version: "1.0.0" });
api.registerTool({ id: "my_mod_tool", name: "ツール", icon: "◆" });
api.registerBrush({ id: "my_mod_brush", draw(ctx, points, opts) { ctx.strokeStyle = opts.color || "#fff"; points.forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke(); } });
api.registerUI({ id: "my_mod_ui", position: "right", html: "<b>hi</b>" });
const off = api.on("shapeAdd", e => api.log.info("追加", e.id, e.shape.type));
api.on("exportEnd", e => { if (!e.ok) api.log.error(e.error); });
off();
api.physics.on("collision", e => api.toast("ti-bolt", e.id + " " + e.detail.speed), { target: "a" });
if (api.physics.isRunning()) api.physics.setVelocity("a", 600, -300);
api.data.set(__modId, "settings", { grid: 20 });
const grid = api.data.get<number>(__modId, "grid", 5);
api.data.registerMigration(__modId, { version: 2, migrate: (d, from) => ({ ...d, from }) });
api.scene.transaction(() => {
  const boxes = api.scene.find({ type: "rect", nameIncludes: "box" });
  api.scene.update(boxes, s => ({ color: "#f00", sw: grid }));
  api.scene.group(api.scene.duplicate(boxes, { dx: 100 }));
}, "複製");
api.blocks.registerCategory("mod_my_mod_cat", { name: "マイMOD", colour: 160 });
api.blocks.register("mod_my_mod_log", {
  kind: "action", category: "mod_my_mod_cat",
  parts: ["記録", { text: "MSG", def: "hi" }, { checkbox: "LOUD", def: true }],
  runtime: "function f(){}",
  code: c => `f(${c.json(c.field("MSG"))}, ${c.checked("LOUD")});`
});
api.registerActionBlock("mod_my_mod_glitch", { action: "skew", parts: [{ el: "T" }, "glitch"], toParams: () => ({ dx: 1 }) });
api.settings.declare([
  { key: "speed", type: "range", min: 0, max: 10, default: 3, label: "速さ" },
  { key: "mode", type: "select", options: ["a", { value: "b", label: "B" }] }
], { title: "My MOD" });
const speed: number = api.settings.get("speed");
api.settings.onChange(e => api.log.debug(e.key, e.value, e.oldValue));
api.settings.set("speed", speed + 1);
(async () => {
  const r = await api.dialog.form({ title: "入力", fields: [{ key: "name", default: "x" }] });
  if (r && (await api.dialog.confirm({ message: "OK?", danger: true }))) await api.dialog.alert("done " + r.name);
  const THREE = await api.libraries.load({ name: "Three.js", url: "https://x/y.js", globalName: "THREE" });
  void THREE;
})();
const m: ModManifest = { id: "my_mod", permissions: ["ui", "data"], apiVersion: ">=1.2", dependencies: { base: "^1.0" } };
void m; void __assets["a.png"];
