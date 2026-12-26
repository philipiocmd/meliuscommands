import { isConfigured } from "./supabase.js";
import { initAuth } from "./auth.js";
import { initBuilder, parseFunctionText, parseEditorLines } from "./builder.js";
import { initMultiFunctions } from "./multi-functions.js";
import { initCommands, loadShared, loadMine } from "./commands.js";
const $ = id => document.getElementById(id);

function navigate(pageId) {
  document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.page === pageId));
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === pageId));
  if (pageId === "sharedPage") loadShared();
  if (pageId === "myPage") loadMine();
}
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => navigate(tab.dataset.page)));
initBuilder();
initMultiFunctions();
initCommands();
await initAuth();

function setUploadStatus(message, error = false) { $("uploadStatus").textContent = message; $("uploadStatus").classList.toggle("error", error); }
function showImportPreview(source, label = "Pasted function") {
  const text = parseFunctionText(source);
  $("execs").value = text;
  $("execs").dispatchEvent(new Event("input", { bubbles: true }));
  const lines = text.split(/\n/).map(line => line.trim()).filter(Boolean);
  const { commands, notes } = parseEditorLines(text);
  const preview = $("importPreview"); preview.hidden = false; preview.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = `${label} · ${commands.length} execution(s) · ${notes.length} note(s)`;
  const list = document.createElement("ol");
  lines.slice(0, 40).forEach(line => {
    const li = document.createElement("li");
    li.textContent = line.startsWith("#") ? `NOTE  ${line}` : line.replace(/^\/+/, "");
    if (line.startsWith("#")) li.className = "import-note-line";
    list.append(li);
  });
  if (lines.length > 40) { const li = document.createElement("li"); li.textContent = `…and ${lines.length - 40} more lines`; list.append(li); }
  preview.append(heading, list);
  setUploadStatus(`Imported ${commands.length} command(s) and ${notes.length} note(s). Leading slashes are removed from commands in generated JSON.`);
  window.dispatchEvent(new CustomEvent("toast", { detail: "Function contents imported into the builder." }));
}
function handleFunction(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".mcfunction")) return setUploadStatus("Please choose a file ending in .mcfunction.", true);
  if (file.size > 1024 * 1024) return setUploadStatus("This file is larger than 1 MB. Please choose a smaller function file.", true);
  const reader = new FileReader();
  reader.onload = () => {
    showImportPreview(String(reader.result || ""), `File: ${file.name}`);
    const base = file.name.replace(/\.mcfunction$/i, "").replace(/[^a-z0-9_-]/gi, "_").slice(0, 32);
    $("cmdName").value = base || "imported_function";
    $("cmdName").dispatchEvent(new Event("input", { bubbles: true }));
  };
  reader.onerror = () => setUploadStatus("The file could not be read.", true);
  reader.readAsText(file);
}
$("importPaste").addEventListener("click", () => {
  const contents = $("functionPaste").value;
  if (!contents.trim()) return setUploadStatus("Paste your .mcfunction contents first.", true);
  if (new TextEncoder().encode(contents).length > 1024 * 1024) return setUploadStatus("The pasted function is larger than 1 MB. Please paste a smaller function.", true);
  showImportPreview(contents);
});
$("clearPaste").addEventListener("click", () => { $("functionPaste").value = ""; });

$("file").addEventListener("change", e => handleFunction(e.target.files[0]));
const drop = $("drop");
["dragenter","dragover"].forEach(name => drop.addEventListener(name, e => { e.preventDefault(); drop.classList.add("drag"); }));
["dragleave","drop"].forEach(name => drop.addEventListener(name, e => { e.preventDefault(); drop.classList.remove("drag"); }));
drop.addEventListener("drop", e => { e.preventDefault(); handleFunction(e.dataTransfer.files[0]); });
let toastTimer;
window.addEventListener("toast", e => {
  const toast = $("toast"); toast.textContent = e.detail; toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
});
if (!isConfigured) $("setupWarning").hidden = false;

$("openBuilderAfterImport").addEventListener("click", () => {
  document.querySelector('[data-page="builderPage"]').click();
  $("cmdName").focus();
});
