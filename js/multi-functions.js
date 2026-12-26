const $ = id => document.getElementById(id);
const MAX_FILES = 100;
const MAX_FILE_BYTES = 1024 * 1024;
let files = [];
let lastBuild = null;

const cleanCommand = line => line.trim().replace(/^\/+/, "").trim();
const safeToken = value => String(value || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "function";

function inferResourceId(file) {
  const path = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
  const match = path.match(/(?:^|\/)data\/([a-z0-9_.-]+)\/functions?\/(.+)\.mcfunction$/i);
  if (match) return `${match[1]}:${match[2]}`;
  const simple = path.match(/^([a-z0-9_.-]+)\/(.+)\.mcfunction$/i);
  if (simple) return `${simple[1]}:${simple[2]}`;
  return `imported:${file.name.replace(/\.mcfunction$/i, "")}`;
}
function splitLines(text) {
  return String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n").map(s => s.trim()).filter(s => s && !s.startsWith("#"));
}
function parseFunctionRefs(command) {
  const refs = [];
  const re = /\bfunction\s+(#[a-z0-9_.-]+:[a-z0-9_./-]+|[a-z0-9_.-]+:[a-z0-9_./-]+)/gi;
  let match;
  while ((match = re.exec(command))) {
    const before = command.slice(0, match.index).trim();
    if (/\bschedule\s*$/.test(before)) continue;
    refs.push({ id: match[1], tag: match[1].startsWith("#") });
  }
  return refs;
}
function buildGraph() {
  const byId = new Map();
  files.forEach(f => {
    if (!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(f.resourceId)) throw new Error(`Invalid function ID "${f.resourceId}". Use namespace:path, for example example:setup/start.`);
    if (byId.has(f.resourceId)) throw new Error(`Duplicate function ID: ${f.resourceId}`);
    byId.set(f.resourceId, f);
  });
  const missing = new Set(), tags = new Set(), edges = new Map();
  files.forEach(f => {
    const refs = splitLines(f.text).flatMap(line => parseFunctionRefs(cleanCommand(line)));
    edges.set(f.resourceId, refs.filter(r => !r.tag && byId.has(r.id)).map(r => r.id));
    refs.forEach(r => { if (r.tag) tags.add(r.id); else if (!byId.has(r.id)) missing.add(r.id); });
  });
  const cycles = [], done = new Set(), active = [];
  function visit(id) {
    if (active.includes(id)) { cycles.push([...active.slice(active.indexOf(id)), id]); return; }
    if (done.has(id)) return;
    active.push(id);
    (edges.get(id) || []).forEach(visit);
    active.pop(); done.add(id);
  }
  files.forEach(f => visit(f.resourceId));
  return { byId, edges, missing: [...missing], tags: [...tags], cycles };
}
function updateFileRows() {
  const host = $("multiFileRows"); host.replaceChildren();
  files.forEach((f, index) => {
    const row = document.createElement("div"); row.className = "multi-file-row";
    const name = document.createElement("span"); name.className = "multi-file-name"; name.textContent = f.name;
    const id = document.createElement("input"); id.value = f.resourceId; id.setAttribute("aria-label", `Resource location for ${f.name}`); id.title = "Minecraft function ID (namespace:path)";
    id.addEventListener("change", () => { f.resourceId = id.value.trim(); updateFileRows(); refresh(); });
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn btn-danger btn-small"; remove.textContent = "Remove";
    remove.addEventListener("click", () => { files.splice(index, 1); updateFileRows(); refresh(); });
    row.append(name, id, remove); host.append(row);
  });
  const root = $("multiRoot"); const old = root.value; root.replaceChildren();
  files.forEach(f => { const o = document.createElement("option"); o.value = f.resourceId; o.textContent = f.resourceId; root.append(o); });
  if (files.some(f => f.resourceId === old)) root.value = old;
}
function report(text, error = false) {
  $("multiStatus").textContent = text;
  $("multiStatus").classList.toggle("error", error);
}
function graphSummary(graph, root) {
  const seen = new Set();
  function walk(id) { if (seen.has(id)) return; seen.add(id); (graph.edges.get(id) || []).forEach(walk); }
  walk(root);
  const lines = [];
  function draw(id, depth, path = new Set()) {
    lines.push(`${"　".repeat(depth)}${path.has(id) ? "↻ " : "• "}${id}`);
    if (path.has(id)) return;
    const next = new Set(path); next.add(id);
    (graph.edges.get(id) || []).forEach(child => draw(child, depth + 1, next));
  }
  draw(root, 0);
  const warnings = [];
  if (graph.missing.length) warnings.push(`Missing functions (not uploaded): ${graph.missing.join(", ")}`);
  if (graph.tags.length) warnings.push(`Function tags cannot be expanded from uploaded files alone: ${graph.tags.join(", ")}`);
  if (graph.cycles.length) warnings.push(`Circular dependency detected: ${graph.cycles.map(c => c.join(" → ")).join("; ")}`);
  return { tree: lines.join("\n"), warnings, reachable: seen.size };
}
function commandJson(id, commands) {
  return { id, executes: commands.map(command => ({ command, silent: $("silent").value === "true", as_console: $("asConsole").value === "true", op_level: Number($("opLevel").value) })) };
}
function makeCommandId(resourceId) { return `fn_${safeToken(resourceId.replace(":", "_"))}`.slice(0, 32); }
function rewriteFunctionCalls(command, commandIds, graph) {
  return command.replace(/\bfunction\s+([a-z0-9_.-]+:[a-z0-9_./-]+)/gi, (full, ref) => {
    if (!graph.byId.has(ref)) return full;
    return commandIds.get(ref) || full;
  });
}
function combineFunction(rootId, graph) {
  const stack = [];
  const unsafe = new Set();
  const errors = [];
  function expand(id) {
    if (stack.includes(id)) { errors.push(`Circular dependency prevents combining: ${[...stack, id].join(" → ")}`); return []; }
    const f = graph.byId.get(id); if (!f) return [];
    stack.push(id);
    const output = [];
    for (const raw of String(f.text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const cmd = cleanCommand(line);
      if (/^\$/.test(cmd) || /\$\([^)]+\)/.test(cmd)) unsafe.add("function macros");
      if (/^return\b/i.test(cmd)) unsafe.add("return commands");
      if (/^schedule\b/i.test(cmd)) unsafe.add("scheduled commands");
      const refs = parseFunctionRefs(cmd);
      if (refs.some(r => r.tag)) { unsafe.add("function tags"); output.push(cmd); continue; }
      const direct = refs.find(r => !r.tag);
      if (direct && graph.byId.has(direct.id)) {
        const before = cmd.slice(0, cmd.indexOf("function"));
        // Only inline a plain function call or execute ... run function. Other wrappers may alter context.
        if (!before.trim()) output.push(...expand(direct.id));
        else { unsafe.add("execute-wrapped function calls (execution context would change)"); output.push(cmd); }
      } else {
        if (direct) unsafe.add("unuploaded function dependencies");
        output.push(cmd);
      }
    }
    stack.pop();
    return output;
  }
  const commands = expand(rootId);
  return { commands, unsafe: [...unsafe], errors };
}
function refresh() {
  if (!files.length) { $("multiTree").textContent = "Upload multiple .mcfunction files to see their dependency tree."; $("multiWarnings").textContent = ""; return; }
  try {
    const graph = buildGraph();
    const root = $("multiRoot").value || files[0].resourceId;
    const summary = graphSummary(graph, root);
    $("multiTree").textContent = summary.tree;
    $("multiWarnings").textContent = summary.warnings.join("\n");
    report(`${files.length} function file(s) loaded · ${summary.reachable} file(s) reachable from selected root.`);
    lastBuild = { graph, root };
  } catch (e) { report(e.message, true); lastBuild = null; }
}
async function addFiles(fileList) {
  const incoming = [...fileList].filter(f => f.name.toLowerCase().endsWith(".mcfunction"));
  if (!incoming.length) return report("Choose one or more .mcfunction files.", true);
  if (files.length + incoming.length > MAX_FILES) return report(`Please keep the upload to ${MAX_FILES} files or fewer.`, true);
  for (const file of incoming) {
    if (file.size > MAX_FILE_BYTES) return report(`${file.name} is larger than 1 MB.`, true);
  }
  try {
    const loaded = await Promise.all(incoming.map(async file => ({ name: file.webkitRelativePath || file.name, resourceId: inferResourceId(file), text: await file.text() })));
    const existing = new Set(files.map(f => f.name));
    files.push(...loaded.filter(f => !existing.has(f.name)));
    updateFileRows(); refresh();
  } catch { report("One or more files could not be read.", true); }
}
function buildSeparate(linkCalls) {
  const { graph, root } = lastBuild;
  const rootName = safeToken($("multiCommandName").value || `run_${root.replace(":", "_")}`);
  const ids = new Map();
  const used = new Set([rootName]);
  files.forEach(f => {
    if (f.resourceId === root) ids.set(f.resourceId, rootName);
    else {
      let id = makeCommandId(f.resourceId), base = id, n = 2;
      while (used.has(id)) id = `${base.slice(0, 27)}_${n++}`;
      used.add(id); ids.set(f.resourceId, id);
    }
  });
  const output = [];
  for (const f of files) {
    const commands = splitLines(f.text).map(cleanCommand).map(cmd => linkCalls ? rewriteFunctionCalls(cmd, ids, graph) : cmd);
    output.push({ filename: `${ids.get(f.resourceId)}.json`, id: ids.get(f.resourceId), json: commandJson(ids.get(f.resourceId), commands) });
  }
  return output;
}
async function downloadZip(items, filename) {
  if (!window.JSZip) throw new Error("ZIP library did not load. Check your internet connection and reload the page.");
  const zip = new window.JSZip();
  items.forEach(item => zip.file(item.filename, JSON.stringify(item.json, null, 2) + "\n"));
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function bind() {
  $("multiFiles").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
  $("multiFolderFiles").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
  $("multiRoot").addEventListener("change", refresh);
  $("multiClear").addEventListener("click", () => { files = []; lastBuild = null; updateFileRows(); refresh(); report("Upload cleared."); });
  const zone = $("multiDrop");
  ["dragenter", "dragover"].forEach(type => zone.addEventListener(type, e => { e.preventDefault(); zone.classList.add("drag"); }));
  ["dragleave", "drop"].forEach(type => zone.addEventListener(type, e => { e.preventDefault(); zone.classList.remove("drag"); }));
  zone.addEventListener("drop", e => addFiles(e.dataTransfer.files));
  $("multiSeparateDownload").addEventListener("click", async () => {
    if (!lastBuild) return report("Upload valid function files first.", true);
    try { const linked = $("multiCallMode").value === "linked"; const items = buildSeparate(linked); await downloadZip(items, "meliuscommands-functions.zip"); report(`Downloaded ${items.length} separate command JSON files${linked ? " with uploaded dependencies linked to generated command names" : " with original Minecraft function calls retained"}.`); }
    catch (e) { report(e.message, true); }
  });
  $("multiCombineDownload").addEventListener("click", () => {
    if (!lastBuild) return report("Upload valid function files first.", true);
    const result = combineFunction(lastBuild.root, lastBuild.graph);
    if (result.errors.length) return report(result.errors.join("\n"), true);
    if (result.unsafe.length) return report(`Combining stopped because it may change behaviour: ${result.unsafe.join(", ")}. Use separate commands instead.`, true);
    if (lastBuild.graph.missing.length || lastBuild.graph.tags.length) return report("Combining stopped: resolve missing function files and function tags first.", true);
    const id = safeToken($("multiCommandName").value || `run_${lastBuild.root.replace(":", "_")}`);
    const json = commandJson(id, result.commands);
    const blob = new Blob([JSON.stringify(json, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    report(`Downloaded one combined command with ${result.commands.length} execution(s).`);
  });
}
export function initMultiFunctions() { bind(); }
