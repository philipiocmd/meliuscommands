# MeliusCommands Builder

A static, GitHub Pages-compatible website for building MeliusCommands JSON, importing `.mcfunction` files, saving personal commands, and publishing public commands using Supabase.

## Project structure

```text
meliuscommands-website/
├── index.html
├── README.md
├── .gitignore
├── css/style.css
├── js/
│   ├── app.js
│   ├── auth.js
│   ├── builder.js
│   ├── multi-functions.js
│   ├── commands.js
│   └── supabase.js
├── supabase/schema.sql
└── assets/
```

No Node.js runtime, build step, server, or paid service is required. The Supabase JavaScript client is loaded from jsDelivr in the browser.

## 1. Create a free Supabase project

1. Open [Supabase](https://supabase.com/) and create an account.
2. Choose **New project**.
3. Select the free plan, give the project a name, choose a strong database password, and select a nearby region.
4. Wait for the project to finish provisioning.
5. In the project dashboard, open **Project Settings → API** (the label may appear as **API Keys** in the newer dashboard).
6. Copy the **Project URL**.
7. Copy the **anon / publishable** key. Depending on the dashboard version, it may be called `anon` or `publishable`.
8. Open `js/supabase.js` in a text editor and replace:
   - `https://YOUR-PROJECT-REF.supabase.co`
   - `YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY`
9. Save the file.

Only the anon/publishable key belongs in browser code. **Never use the `service_role` key or a secret key in this website.** The anon key is designed to be public; Row Level Security (RLS) protects the data.

## 2. Create the database and security policies

1. In Supabase, open **SQL Editor**.
2. Choose **New query**.
3. Open `supabase/schema.sql` from this project.
4. Copy the entire file into the SQL editor.
5. Press **Run**.
6. Open **Table Editor** and check that `profiles` and `commands` exist.
7. Open **Authentication → Policies** or the table's RLS panel and confirm RLS is enabled for both tables.

The SQL creates:
- `profiles`, which stores public display names.
- `commands`, which stores the MeliusCommands JSON and whether it is public.
- Indexes for owner and gallery queries.
- RLS policies so users can only change their own commands, while anyone can read public commands.
- A trigger that creates a profile when a user registers.

The `profiles` table only contains display names and account IDs. Its read policy makes creator names available for public gallery cards. Do not add private profile information to this table.

## 3. Configure authentication

1. In Supabase, open **Authentication → URL Configuration**.
2. Add your eventual GitHub Pages URL to **Site URL**. It will look like `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.
3. Add that same URL under **Redirect URLs**. If you use a custom domain, add it too.
4. For local testing, you may also add the exact local URL you use, such as `http://localhost:8000/`.
5. Under **Authentication → Providers → Email**, make sure Email is enabled.
6. Decide whether to require email confirmation. If it is enabled, users must click the confirmation email before they can sign in.
7. For password reset, configure the email template if you want, and make sure the site URL is allow-listed.

The website uses Supabase Auth for registration, login, persistent sessions, logout, and password reset. Passwords are not stored in localStorage. If email confirmation is on, the page tells new users to check their inbox.

### Password reset note

The password-reset email returns the user to the configured site URL. Supabase may show its recovery flow in the URL hash. The current starter UI sends the reset email; if your Supabase template redirects with a recovery token, the user may need a dedicated “set new password” form to complete the change. Configure the recovery template to point back to the deployed site and test the full flow before inviting users. The starter does not claim a reset is complete merely because an email was sent.

## 4. Deploy to GitHub Pages

1. Sign in to [GitHub](https://github.com/).
2. Click **New repository**.
3. Give it a name, for example `meliuscommands-website`.
4. Choose **Public** (GitHub Pages is available for public repositories on GitHub Free).
5. Create the repository.
6. Upload the contents of this project folder. Upload the files and folders themselves; `index.html` must be in the repository root.
7. Open the repository's **Settings → Pages**.
8. Under **Build and deployment**, choose **Deploy from a branch**.
9. Select branch `main` and folder `/ (root)`, then save.
10. Wait for GitHub Pages to publish. The URL appears on the Pages settings screen.

The app uses relative paths (`./css/...` and `./js/...`) so it works from a GitHub Pages project subpath.

## Local testing on Windows (no Node.js)

Do not double-click `index.html` to test the live builder. This project uses browser JavaScript modules, and browsers block module imports from `file://` pages.

1. Install Python from python.org if it is not already installed.
2. Open the project folder in File Explorer.
3. Click the address bar, type `cmd`, and press Enter.
4. Run `py -m http.server 8000`.
5. Open `http://localhost:8000` in your browser.
6. Press Ctrl+C in Command Prompt to stop the local server.

This is only a temporary local preview server. GitHub Pages hosts the website normally over HTTPS.

## 5. Update the website later

1. Edit the files on your computer.
2. Open the GitHub repository.
3. Choose **Add file → Upload files**.
4. Upload the changed files while keeping the same folder structure.
5. Commit the changes.
6. GitHub Pages automatically republishes the site.

## 6. Using the builder

- Enter a command name without `/`.
- Add arguments and choose a Brigadier/Minecraft argument type.
- Use `${argument_id}` in execution commands.
- Add one execution per line, or paste a whole `.mcfunction` file into the importer.
- Lines whose first non-space character is `#` are saved as editor notes, not executable commands.
- A leading `/` (or several leading `/` characters) is automatically removed from each command. Slashes elsewhere in the command are left untouched.
- Choose silent, console, and operator-level options.
- Download JSON and put it in `config/melius-commands/commands`, then run `/reload`.

### Function Importer page

The workspace is split into Command Builder, Function Importer, Shared Commands, My Commands, and Account pages. Single-file and multi-function imports live on the dedicated Function Importer page instead of extending the command editor into one long scroll.

### `.mcfunction` importer

Choose or drop a `.mcfunction` file, or paste its contents into the paste box and select **Import pasted function**. Blank lines are ignored. Lines beginning with `#` are kept as editor notes and are never turned into executions. Other lines stay in order. One or more leading `/` characters are removed from the beginning of each command only; slashes inside a command are unchanged. An uploaded filename becomes the command name; pasted text keeps the current command name.

Notes are stored separately as editor metadata when saving to Supabase. They are not included in downloaded MeliusCommands JSON because the documented execution format has no comment execution type. This keeps the exported JSON compatible with the mod. The importer reads files locally in your browser; it does not upload the function file to Supabase.

## 7. Sharing and privacy

- Unchecked **Publish this command** saves a private command.
- Checked **Publish this command** saves a public command that appears in the gallery.
- A public command can be viewed, downloaded, or loaded into the builder by anyone.
- Loading someone else's command does not edit their original. Save it to create your own copy.
- The database's RLS policies enforce privacy. Frontend filters are not the security boundary.

## 8. Important limitations and testing

This is a static starter application. You must configure a real Supabase project and test its email settings before public use. The assistant cannot test registration, email delivery, password reset, cross-account isolation, or live community sharing without access to your Supabase project and credentials.

Before launch, test with two separate test accounts:
1. Register and confirm both accounts if confirmation is enabled.
2. Save a private command as account A. Confirm account B cannot see it.
3. Publish a different command as account A. Confirm account B can see it.
4. Try editing/deleting A's command while signed in as B; the database should reject it.
5. Test password reset from the deployed GitHub Pages URL.
6. Test downloads and single-file `.mcfunction` import on desktop and mobile.
7. Test multi-file import with a root function, a child function, a missing dependency, a circular dependency, and a repeated child call.
8. Test both separate modes in a backup Minecraft world. In particular, verify that linked generated command IDs are callable in your installed MeliusCommands version.
9. Confirm the combine button blocks macro, `return`, scheduled, tag, missing-dependency, and cycle cases.

Do not disable RLS to make an error disappear. Check the SQL policies and browser console instead.

## References

- [MeliusCommands source repository](https://github.com/DrexHD/MeliusCommands)
- [MeliusCommands argument types](https://github.com/DrexHD/MeliusCommands/blob/main/ARGUMENTS.md)
- [Supabase JavaScript documentation](https://supabase.com/docs/reference/javascript/introduction)
- [Supabase Auth documentation](https://supabase.com/docs/guides/auth)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [GitHub Pages documentation](https://docs.github.com/en/pages)
