import { supabase, isConfigured } from "./supabase.js";
import { getUser } from "./auth.js";
import { getBuilderState, loadCommand, validateCommand } from "./builder.js";
const $ = id => document.getElementById(id);
let editingId = null;
const status = (id, message, error = false) => { const el = $(id); el.textContent = message; el.classList.toggle("error", error); };
function safeText(el, text) { el.textContent = text ?? ""; }
function downloadJson(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = `${String(name || "command").replace(/[^a-z0-9_-]/gi, "_")}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function showDialog(command) {
  const host = $("dialogContent"); host.replaceChildren();
  const title = document.createElement("h3"); title.textContent = `/${command.name}`;
  const desc = document.createElement("p"); desc.className = "muted"; desc.textContent = command.description || "No description provided.";
  const pre = document.createElement("pre"); pre.textContent = JSON.stringify(command.command_data, null, 2);
  host.append(title, desc);
  const notes = String(command.source_text || "").split(/\r?\n/).map(line => line.trim()).filter(line => line.startsWith("#"));
  if (notes.length) {
    const noteHeading = document.createElement("h4"); noteHeading.textContent = `Notes (${notes.length})`;
    const noteList = document.createElement("ul");
    notes.forEach(note => { const item = document.createElement("li"); item.textContent = note.replace(/^#+\s?/, ""); noteList.append(item); });
    host.append(noteHeading, noteList);
  }
  host.append(pre);
  $("commandDialog").showModal();
}
function card(command, { own = false } = {}) {
  const article = document.createElement("article"); article.className = "command-card";
  const title = document.createElement("h3"); title.textContent = "/" + command.name;
  const desc = document.createElement("p"); desc.textContent = command.description || "No description provided.";
  const meta = document.createElement("div"); meta.className = "command-meta";
  const author = command.profiles?.display_name || command.display_name || (own ? "Your command" : "Community member");
  meta.textContent = `${author} · ${command.is_public ? "Public" : "Private"}`;
  const actions = document.createElement("div"); actions.className = "card-actions";
  const view = document.createElement("button"); view.className = "btn btn-secondary btn-small"; view.textContent = "View JSON"; view.onclick = () => showDialog(command);
  const load = document.createElement("button"); load.className = "btn btn-secondary btn-small"; load.textContent = own ? "Edit" : "Load into builder";
  load.onclick = () => { editingId = own ? command.id : null; loadCommand(command.command_data, command.description, command.source_text ?? null); $("publishToggle").checked = own && command.is_public; document.querySelector('[data-page="builderPage"]').click(); window.dispatchEvent(new CustomEvent("toast", { detail: own ? "Command loaded for editing. Return to My Commands and save your changes." : "Public command loaded into the builder." })); };
  const dl = document.createElement("button"); dl.className = "btn btn-secondary btn-small"; dl.textContent = "Download"; dl.onclick = () => downloadJson(command.name, command.command_data);
  actions.append(view, load, dl);
  if (!own && getUser()) {
    const copy = document.createElement("button"); copy.className = "btn btn-primary btn-small"; copy.textContent = "Save a copy";
    copy.onclick = async () => {
      const { error } = await supabase.from("commands").insert({ user_id: getUser().id, name: command.name, description: command.description || "", command_data: command.command_data, source_text: command.source_text || "", is_public: false });
      if (error) window.dispatchEvent(new CustomEvent("toast", { detail: `Could not save copy: ${error.message}` }));
      else { window.dispatchEvent(new CustomEvent("toast", { detail: `Saved /${command.name} to My Commands.` })); await loadMine(); }
    };
    actions.append(copy);
  }
  if (own) {
    const del = document.createElement("button"); del.className = "btn btn-danger btn-small"; del.textContent = "Delete";
    del.onclick = async () => { if (!confirm(`Delete /${command.name}? This cannot be undone.`)) return; const { error } = await supabase.from("commands").delete().eq("id", command.id); if (error) status("myStatus", error.message, true); else { if (editingId === command.id) editingId = null; await loadMine(); status("myStatus", "Command deleted."); } };
    actions.append(del);
  }
  article.append(title, desc, meta, actions); return article;
}
export async function saveCurrent() {
  if (!isConfigured || !getUser()) { status("myStatus", "Sign in after configuring Supabase to save commands.", true); return; }
  const state = getBuilderState();
  if (state.errors.length) { status("myStatus", state.errors.join(" "), true); return; }
  const payload = { user_id: getUser().id, name: state.name, description: state.description, command_data: state.command_data, source_text: state.source_text, is_public: $("publishToggle").checked, updated_at: new Date().toISOString() };
  let request;
  if (editingId) request = supabase.from("commands").update(payload).eq("id", editingId).eq("user_id", getUser().id).select().single();
  else request = supabase.from("commands").insert(payload).select().single();
  const { error } = await request;
  if (error) status("myStatus", error.message, true);
  else { editingId = null; status("myStatus", payload.is_public ? "Command saved and published to the gallery." : "Command saved to your library."); await loadMine(); await loadShared(); }
}
export async function loadMine() {
  const host = $("myCommands"); host.replaceChildren();
  if (!isConfigured || !getUser()) { const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = "Sign in to see your saved commands. Your private commands are only visible to your account."; host.append(empty); return; }
  const { data, error } = await supabase.from("commands").select("id,user_id,name,description,command_data,source_text,is_public,created_at,updated_at").eq("user_id", getUser().id).order("updated_at", { ascending: false });
  if (error) { status("myStatus", error.message, true); return; }
  if (!data.length) { const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = "No saved commands yet. Build one and choose “Save current command”."; host.append(empty); return; }
  data.forEach(c => host.append(card(c, { own: true })));
}
export async function loadShared() {
  const host = $("sharedGrid"); host.replaceChildren();
  if (!isConfigured) { const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = "Add your Supabase URL and anon key in js/supabase.js to connect the community gallery."; host.append(empty); return; }
  const search = $("sharedSearch").value.trim();
  let query = supabase.from("commands").select("id,user_id,name,description,command_data,source_text,is_public,created_at,profiles(display_name)").eq("is_public", true);
  if (search) query = query.or(`name.ilike.%${search.replace(/[,%()]/g, "")}%,description.ilike.%${search.replace(/[,%()]/g, "")}%`);
  const sort = $("sharedSort").value;
  query = query.order(sort === "az" ? "name" : "created_at", { ascending: sort === "oldest" || sort === "az" });
  const { data, error } = await query.limit(100);
  if (error) { const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = "Could not load the gallery. Check the Supabase SQL and policies."; host.append(empty); status("sharedStatus", error.message, true); return; }
  if (!data.length) { const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = search ? "No public commands match that search." : "No public commands yet. Be the first to share one!"; host.append(empty); return; }
  data.forEach(c => host.append(card(c)));
}
export function initCommands() {
  $("saveCurrent").addEventListener("click", saveCurrent);
  $("saveBuilder").addEventListener("click", saveCurrent);
  $("sharedSearch").addEventListener("input", debounce(loadShared, 250));
  $("sharedSort").addEventListener("change", loadShared);
  window.addEventListener("authchange", () => { editingId = null; loadMine(); loadShared(); });
  $("myPage").addEventListener("click", e => { if (e.target.closest('[data-page="builderPage"]')) editingId = null; });
  loadMine(); loadShared();
}
function debounce(fn, ms) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); }; }
