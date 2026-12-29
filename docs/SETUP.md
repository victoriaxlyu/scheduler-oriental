# Setting up a Supabase project

Used for the test project (`cafe-test`), the real one, and any restore. Never put a secret key
(`sb_secret_…`), the database password, the Gmail app password or the backup passphrase in this repo.

## The project

1. supabase.com → a Free organization → new project. Pick the region nearest the cafe. Make a database password
   of letters and numbers only and save it in your password manager.
2. **SQL Editor**: run each `db/*.sql` file in number order.
3. **Authentication → Sign In / Providers → Email**: Email on, **Confirm email off**, minimum password length 8.
   Leave new signups allowed: the database refuses anyone without an invite.
4. **Authentication → URL Configuration**: set the Site URL and add it as a Redirect URL.
   Test: `http://localhost:8000`. Real: `https://victoriaxlyu.github.io/scheduler-oriental/`.
5. Put the **Project URL** and **publishable** key (**Settings → API Keys**) in `js/config.js`.
6. **SQL Editor**: `select private.create_owner('Owner name', 'owner@email');`, then open the site's address
   followed by `#invite=` and the code it returns.

## Email

1. A Gmail for the cafe, with 2-Step Verification and an **App password**.
2. **Authentication → SMTP Settings**: custom SMTP on. Host `smtp.gmail.com`, port `587`, username and sender are
   the Gmail address, password is the app password.
3. **Authentication → Emails → Templates → Reset password**. Without this, email scanners can use up reset
   links before people open them. Subject `Reset your Oriental Cafe password`, body:

   ```html
   <h2>Reset your password</h2>
   <p>Open this link to pick a new password:</p>
   <p><a href="{{ .RedirectTo }}#reset={{ .TokenHash }}">Pick a new password</a></p>
   <p>The link works once, for one hour. If you didn't ask for it, you can ignore this email.</p>
   ```

## GitHub

The daily keep-awake and weekly backup are in `.github/workflows/`. The backup needs two secrets:
see [BACKUPS.md](BACKUPS.md).
