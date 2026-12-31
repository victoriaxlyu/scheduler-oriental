# Backups

Every Sunday GitHub copies the database, locks the copy with your passphrase and keeps it for 90 days
(about 12 backups). Supabase's Free plan has no backups of its own, so these are the only ones.

**In a backup:** every schedule, shift, setting, availability entry and drop reason, plus the logins
(emails and scrambled passwords). That's why it's locked. **Not in it:** the database's structure and rules,
which are `db/*.sql` in this repo, and Supabase's dashboard settings ([SETUP.md](SETUP.md)).

## The two secrets

On GitHub: the repo → **Settings → Secrets and variables → Actions → New repository secret**.

| Name (exactly) | Value | Where it comes from |
|---|---|---|
| `SUPABASE_DB_URL` | The **Session pooler** connection string, with your database password in place of `[YOUR-PASSWORD]` | Supabase dashboard → your project → **Connect** (top of the page) → **Session pooler**. The password is the one you saved when you made the project |
| `BACKUP_PASSPHRASE` | A long random passphrase, 20 characters or more | Make it in your password manager, and keep it there |

- GitHub never shows a secret again, only lets you replace it.
- **Without the passphrase no backup can be opened.** Nobody can reset it.
- If the database password has symbols such as `@ : / # ?`, it won't work inside the string. Reset it to letters
  and numbers only (**Project Settings → Database**).

## The monthly check

1. GitHub → **Actions** → **Backup**: the last Sunday's run has a green tick. (GitHub emails you when one fails.)
2. Open it, download the file under **Artifacts** and keep a copy on your own computer.
3. **Keep awake** is green too. In a public repo GitHub turns timers off after 60 quiet days: press **Enable**.

To make a backup at any other time: **Actions → Backup → Run workflow**.

## Open a backup

Once: `brew install gnupg`. Then unzip the download and, in that folder:

```sh
gpg --output backup.tar.gz --decrypt backup.tar.gz.gpg
tar -xzf backup.tar.gz
```

It asks for the passphrase. You get `roles.sql`, `schema.sql` and `data.sql`. **These are not locked any more:
delete them when you're done, and never commit them.**

## Restore into a new project

Tried in the restore drill (December 2026): it loaded without errors, every row count matched, and an
existing password still signed in.

1. Make a new Supabase project.
2. **SQL Editor**: run each `db/*.sql` file in number order.
3. Once: `brew install libpq`. Copy the new project's **Session pooler** string and delete
   `:[YOUR-PASSWORD]` from it, so `psql` asks for the password and it stays out of your Terminal history.
   Check that the string is the new project's, then run this in the folder with `data.sql`. It saves nothing
   unless every line works.

   ```sh
   "$(brew --prefix libpq)/bin/psql" \
     --single-transaction --variable ON_ERROR_STOP=1 \
     --command 'delete from public.settings' \
     --command 'delete from private.heartbeat' \
     --command 'SET session_replication_role = replica' \
     --file data.sql \
     --command 'insert into private.heartbeat default values on conflict do nothing' \
     --dbname 'PASTE THE CONNECTION STRING'
   ```

4. Redo the dashboard settings in [SETUP.md](SETUP.md), including the email template.
5. Put the new URL (without `/rest/v1/`) and publishable key in `js/config.js`, and update the
   `SUPABASE_DB_URL` secret.

People sign in with the same email and password as before.
