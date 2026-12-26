export const ARGUMENT_TYPES = [
  ["minecraft:entity player", "Player"],
  ["minecraft:entity players", "Players"],
  ["minecraft:entity entity", "Entity"],
  ["minecraft:entity entities", "Entities"],
  ["brigadier:string single_word", "Text — one word"],
  ["brigadier:string quotable_phrase", "Text — phrase"],
  ["brigadier:string greedy_phrase", "Text — full line"],
  ["brigadier:integer", "Whole number"],
  ["brigadier:integer 0 100", "Whole number (0–100)"],
  ["brigadier:double", "Decimal number"],
  ["brigadier:bool", "True / false"],
  ["minecraft:vec3 false", "Position (x y z)"],
  ["minecraft:vec2 false", "Position (x z)"],
  ["minecraft:block_pos", "Block position"],
  ["minecraft:game_profile", "Player profile"],
  ["minecraft:item_stack", "Item"],
  ["minecraft:resource_location", "Resource location"],
  ["minecraft:message", "Chat message"],
  ["minecraft:gamemode", "Gamemode"],
  ["minecraft:color", "Colour"],
  ["minecraft:dimension", "Dimension"],
  ["minecraft:rotation", "Rotation"],
  ["minecraft:time 0", "Time"],
  ["minecraft:uuid", "UUID"],
  ["minecraft:nbt_compound_tag", "NBT compound"]
];

const $ = id => document.getElementById(id);
export let args = [{ id: "target", type: "minecraft:entity player" }];

function safeId(value) { return /^[a-zA-Z0-9_-]{1,32}$/.test(value); }

// Lines beginning with # are editor notes, not executable commands.
// Only slash prefixes at the beginning of a command are stripped.
export function parseEditorLines(text) {
  const commands = [];
  const notes = [];
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      notes.push(line.replace(/^#+\s?/, "").trim());
      continue;
    }
    const command = line.replace(/^\/+/, "").trim();
    if (command) commands.push(command);
  }
  return { commands, notes };
}
function collectExecutions(commands) {
  const silent = $("silent").value === "true";
  const asConsole = $("asConsole").value === "true";
  const opLevel = Number($("opLevel").value);
  return commands.map(command => ({ command, silent, as_console: asConsole, op_level: opLevel }));
}

// MeliusCommands nodes are a tree: the root is a literal and arguments are child nodes.
// Put the execution list on the final argument node so the command executes once its
// complete argument path has been supplied.
export function buildCommand(commands = parseEditorLines($("execs").value).commands) {
  const name = $("cmdName").value.trim();
  const executions = collectExecutions(commands);
  const root = { id: name, executes: args.length ? [] : executions };
  let parent = root;
  if (args.length) {
    let currentArray = root.arguments = [];
    args.forEach((arg, index) => {
      const node = { id: arg.id.trim(), type: arg.type.trim() };
      if (index === args.length - 1) node.executes = executions;
      currentArray.push(node);
      parent = node;
      if (index !== args.length - 1) currentArray = node.arguments = [];
    });
  }
  return root;
}

export function validateCommand(parsed = parseEditorLines($("execs").value)) {
  const errors = [];
  const name = $("cmdName").value.trim();
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(name)) errors.push("Command name must be 1–32 letters, numbers, underscores or hyphens.");
  if ($("description").value.length > 180) errors.push("Description must be 180 characters or fewer.");
  const ids = new Set();
  args.forEach((arg, i) => {
    if (!safeId(arg.id.trim())) errors.push(`Argument ${i + 1}: use a 1–32 character ID with letters, numbers, _ or -.`);
    if (ids.has(arg.id.trim())) errors.push(`Argument ID "${arg.id}" is duplicated.`);
    ids.add(arg.id.trim());
    if (!arg.type.trim()) errors.push(`Argument ${i + 1} needs a type.`);
  });
  if (!parsed.commands.length) errors.push("Add at least one execution command. Lines beginning with # are notes, not executions.");
  const known = new Set(args.map(a => a.id.trim()));
  const used = [...parsed.commands.join("\n").matchAll(/\$\{([^}]+)\}/g)].map(m => m[1]);
  used.forEach(id => {
    if (!known.has(id) && !id.includes(":")) errors.push(`Placeholder \${${id}} does not match an argument ID.`);
  });
  return errors;
}

function renderArgs() {
  const host = $("args");
  host.replaceChildren();
  args.forEach((arg, index) => {
    const row = document.createElement("div");
    row.className = "arg-row";
    const idWrap = document.createElement("div"); idWrap.className = "field";
    const idLabel = document.createElement("label"); idLabel.textContent = "Argument ID";
    const idInput = document.createElement("input"); idInput.value = arg.id; idInput.maxLength = 32; idInput.placeholder = "target"; idInput.setAttribute("aria-label", `Argument ${index + 1} ID`);
    idInput.addEventListener("input", () => { args[index].id = idInput.value; update(); });
    idWrap.append(idLabel, idInput);
    const typeWrap = document.createElement("div"); typeWrap.className = "field";
    const typeLabel = document.createElement("label"); typeLabel.textContent = "Argument type";
    const typeSelect = document.createElement("select"); typeSelect.setAttribute("aria-label", `Argument ${index + 1} type`);
    ARGUMENT_TYPES.forEach(([value, label]) => { const opt = document.createElement("option"); opt.value = value; opt.textContent = label; typeSelect.append(opt); });
    if (!ARGUMENT_TYPES.some(([v]) => v === arg.type)) { const opt = document.createElement("option"); opt.value = arg.type; opt.textContent = `Custom: ${arg.type}`; typeSelect.append(opt); }
    typeSelect.value = arg.type;
    typeSelect.addEventListener("change", () => { args[index].type = typeSelect.value; update(); });
    typeWrap.append(typeLabel, typeSelect);
    const remove = document.createElement("button"); remove.className = "btn btn-danger btn-small"; remove.type = "button"; remove.textContent = "Remove";
    remove.addEventListener("click", () => { args.splice(index, 1); renderArgs(); update(); });
    row.append(idWrap, typeWrap, remove); host.append(row);
  });
}

function update() {
  // Parse the editor once per refresh and reuse the result for JSON, validation and notes.
  const parsed = parseEditorLines($("execs").value);
  const obj = buildCommand(parsed.commands);
  const errors = validateCommand(parsed);
  $("preview").textContent = JSON.stringify(obj, null, 2);
  $("usage").textContent = "/" + ($("cmdName").value.trim() || "command") + args.map(a => ` <${a.id || "argument"}>`).join("");
  $("validation").textContent = errors.join("\n");
  $("validation").style.whiteSpace = "pre-line";
  const notesHost = $("notesPreview");
  if (notesHost) {
    const fragment = document.createDocumentFragment();
    if (parsed.notes.length) {
      const label = document.createElement("div");
      label.className = "notes-preview-title";
      label.textContent = `EDITOR NOTES · ${parsed.notes.length}`;
      fragment.append(label);
      parsed.notes.forEach(note => {
        const item = document.createElement("div");
        item.className = "note-chip";
        item.textContent = note || "(empty note)";
        fragment.append(item);
      });
    }
    notesHost.replaceChildren(fragment);
  }
  return { obj, errors, parsed };
}
export function getBuilderState() {
  const { obj, errors } = update();
  return { name: $("cmdName").value.trim(), description: $("description").value.trim(), source_text: $("execs").value, command_data: obj, errors };
}
export function loadCommand(data, description = "", sourceText = null) {
  const node = structuredClone(data);
  $("cmdName").value = node.id || "mycommand";
  $("description").value = description || "";
  $("execs").value = "";
  $("silent").value = "true"; $("asConsole").value = "false"; $("opLevel").value = "4";
  args = [];
  let current = node;
  while (current.arguments?.length) {
    const arg = current.arguments[0];
    args.push({ id: arg.id || "", type: arg.type || "brigadier:string single_word" });
    current = arg;
  }
  const execs = current.executes || node.executes || [];
  $("execs").value = sourceText !== null ? sourceText : execs.map(e => typeof e === "string" ? e : e.command).join("\n");
  if (execs.length && typeof execs[0] === "object") {
    $("silent").value = String(execs[0].silent ?? true);
    $("asConsole").value = String(execs[0].as_console ?? true);
    $("opLevel").value = String(execs[0].op_level ?? 4);
  }
  renderArgs(); update();
}
export function initBuilder({ onChange } = {}) {
  renderArgs();
  const refreshPreview = () => {
    try {
      update();
      onChange?.();
    } catch (error) {
      const validation = $("validation");
      if (validation) validation.textContent = `Preview error: ${error.message}`;
      console.error("MeliusCommands live preview failed:", error);
    }
  };
  ["cmdName","description","execs","silent","asConsole","opLevel"].forEach(id => {
    $(id).addEventListener("input", refreshPreview);
    $(id).addEventListener("change", refreshPreview);
  });
  $("addArg").addEventListener("click", () => {
    args.push({ id: `argument${args.length + 1}`, type: "brigadier:string single_word" });
    renderArgs(); refreshPreview();
  });
  $("reset").addEventListener("click", () => {
    $("cmdName").value = "heal"; $("description").value = "Heals a player";
    $("execs").value = "effect give ${target} minecraft:instant_health 1 1\neffect give ${target} minecraft:saturation 1 1";
    $("silent").value = "true"; $("asConsole").value = "false"; $("opLevel").value = "4";
    args = [{ id: "target", type: "minecraft:entity player" }];
    $("publishToggle").checked = false; renderArgs(); refreshPreview();
  });
  $("download").addEventListener("click", () => {
    const { obj, errors } = update(); if (errors.length) return alert(errors.join("\n"));
    const blob = new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = `${$("cmdName").value.trim()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $("copy").addEventListener("click", async () => {
    const { obj, errors } = update(); if (errors.length) return alert(errors.join("\n"));
    try { await navigator.clipboard.writeText(JSON.stringify(obj, null, 2)); window.dispatchEvent(new CustomEvent("toast", { detail: "JSON copied to clipboard." })); }
    catch { window.dispatchEvent(new CustomEvent("toast", { detail: "Clipboard unavailable. Use Download JSON instead." })); }
  });
  refreshPreview();
}
export function parseFunctionText(text) {
  // Keep notes and command order in the editor; generation filters notes and strips leading slashes.
  return String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trimEnd();
}
