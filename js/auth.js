import { supabase, isConfigured } from "./supabase.js";
const $ = id => document.getElementById(id);
let mode = "login";
let currentUser = null;
export const getUser = () => currentUser;
const setStatus = (message, error = false) => { $("accountStatus").textContent = message; $("accountStatus").classList.toggle("error", error); };

function friendlyError(error) {
  const msg = error?.message || "Something went wrong. Please try again.";
  if (/invalid login credentials/i.test(msg)) return "Email or password is incorrect.";
  if (/already registered|user already exists/i.test(msg)) return "An account with this email already exists. Try signing in.";
  if (/password should be at least/i.test(msg)) return "Your password is too short. Check Supabase's password rules.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email using the link we sent you.";
  if (/rate limit/i.test(msg)) return "Too many attempts. Wait a little and try again.";
  return msg;
}
function setMode(next) {
  mode = next;
  document.querySelectorAll(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.auth === mode));
  $("displayNameField").hidden = mode !== "register";
  $("authSubmit").textContent = mode === "register" ? "Create account" : "Sign in";
  $("forgotPassword").hidden = mode !== "login";
  $("accountPassword").autocomplete = mode === "register" ? "new-password" : "current-password";
  setStatus("");
}
function renderUser(user) {
  currentUser = user || null;
  $("signedOut").hidden = Boolean(user);
  $("signedIn").hidden = !user;
  $("accountDot").classList.toggle("visible", Boolean(user));
  if (user) {
    $("userEmail").textContent = user.email || "Signed in";
    $("userDisplayName").textContent = user.user_metadata?.display_name || "MeliusCommands account";
    $("accountTitle").textContent = "Your account";
    $("setupWarning").hidden = true;
  } else {
    $("accountTitle").textContent = "Sign in to your workspace";
    $("setupWarning").hidden = isConfigured;
  }
  window.dispatchEvent(new CustomEvent("authchange", { detail: user || null }));
}
export async function initAuth() {
  if (!isConfigured) {
    $("setupWarning").hidden = false;
    setStatus("Add your Supabase details to enable online accounts.", true);
    return;
  }
  document.querySelectorAll(".auth-tab").forEach(b => b.addEventListener("click", () => setMode(b.dataset.auth)));
  $("authSubmit").addEventListener("click", async () => {
    const email = $("accountEmail").value.trim(), password = $("accountPassword").value;
    if (!email || !password) return setStatus("Enter your email address and password.", true);
    $("authSubmit").disabled = true; setStatus(mode === "register" ? "Creating your account…" : "Signing in…");
    try {
      if (mode === "register") {
        const display_name = $("accountName").value.trim().slice(0, 40);
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name }, emailRedirectTo: location.href.split("#")[0] } });
        if (error) throw error;
        if (!data.session) setStatus("Account created! Check your email and confirm your address before signing in.");
        else setStatus("Account created successfully.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setStatus("Signed in successfully.");
      }
    } catch (e) { setStatus(friendlyError(e), true); }
    finally { $("authSubmit").disabled = false; }
  });
  $("forgotPassword").addEventListener("click", async () => {
    const email = $("accountEmail").value.trim();
    if (!email) return setStatus("Enter your email address first.", true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] });
      if (error) throw error;
      setStatus("If an account exists for that email, a password reset link has been sent.");
    } catch (e) { setStatus(friendlyError(e), true); }
  });
  $("signOut").addEventListener("click", async () => {
    const { error } = await supabase.auth.signOut();
    if (error) setStatus(friendlyError(error), true); else setStatus("Signed out.");
  });
  const { data: { session } } = await supabase.auth.getSession();
  renderUser(session?.user || null);
  supabase.auth.onAuthStateChange((event, sessionNow) => {
    renderUser(sessionNow?.user || null);
    if (event === "PASSWORD_RECOVERY") {
      $("passwordRecovery").hidden = false;
      $("signedIn").hidden = true;
      setStatus("Choose a new password to finish resetting your account.");
      document.querySelector('[data-page="accountPage"]').click();
    }
  });
  $("updatePassword").addEventListener("click", async () => {
    const password = $("newPassword").value;
    if (password.length < 6) return setStatus("Enter a password with at least 6 characters.", true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) setStatus(friendlyError(error), true);
    else { $("passwordRecovery").hidden = true; $("newPassword").value = ""; setStatus("Your password has been updated."); }
  });
}
