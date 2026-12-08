# Setup for Jun — student accounts and the teacher dashboard

The reviewer stays a static site. Student logins and progress live in Supabase (a hosted Postgres database). Nothing here works until you create that project and paste two public values into `supabase-config.js`.

Do not merge this until you have clicked through it yourself.

## 1. Create the Supabase project

1. Go to [https://supabase.com/dashboard](https://supabase.com/dashboard) and create a new project.
2. Wait until the database is ready.
3. Open **Project Settings → API Keys**.
4. Copy the **Project URL** (it looks like `https://abcdefgh.supabase.co`).
5. Copy the **anon** key, or the **publishable** key if that is what the page shows (publishable keys start with `sb_publishable_`).
6. Do **not** copy the **service_role** key or any secret key. Those must never go in this repo or in the website.

## 2. Turn on email login, and let students in without a confirmation mail

1. Open **Authentication → Providers → Email**. Leave Email on.
2. Turn **Confirm email** off. Students can then log in as soon as they create an account. (Supabase's built-in mail only sends a few messages per hour. A whole class signing up at once would get stuck waiting for confirmation mails.)
3. Open **Authentication → URL Configuration**.
4. Set **Site URL** to:

   `https://jun-ejercito.github.io/seisan-kanri-reviewer/`

5. Add these **Redirect URLs** (password reset will not work without them):

   - `https://jun-ejercito.github.io/seisan-kanri-reviewer/`
   - `https://jun-ejercito.github.io/seisan-kanri-reviewer/index.html`
   - `https://jun-ejercito.github.io/seisan-kanri-reviewer/admin.html`
   - `http://localhost:8000/`
   - `http://localhost:8000/index.html`
   - `http://localhost:8000/admin.html`

   If you open the site from another address, add that exact address too.

## 3. Create the tables

1. Open **SQL Editor → New query**.
2. Paste the whole file `supabase/schema.sql`.
3. Run it. You should see success. You can run the same file again later; it keeps existing rows.

## 4. Paste the URL and key

Open `supabase-config.js`. It is the only file that should contain these values. Put them inside the quotes:

```javascript
window.SEISAN_SUPABASE = {
  url: "https://YOUR-PROJECT.supabase.co",
  anonKey: "YOUR-ANON-OR-PUBLISHABLE-KEY"
};
```

Save the file. Do not put a real student name, password, or the service_role key in the repo.

## 5. Make your own account the teacher

1. On your computer, in this folder, run:

   ```bash
   python3 -m http.server 8000
   ```

2. Open `http://localhost:8000/` and create an account with the email you actually read and a password of at least 8 characters.
3. Back in the Supabase **SQL Editor**, run this. Change the email to the one you just used:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = (
     select id from auth.users
     where lower(email) = lower('jun@example.com')
   );
   ```

4. Check it:

   ```sql
   select u.email, p.display_name, p.role
   from public.profiles p
   join auth.users u on u.id = p.id;
   ```

   Your row should say `admin`. Every student stays `student`. The website cannot change this. A student cannot open the dashboard or read another student's rows. The database blocks that even if someone rewrites the page.

5. Log out of the reviewer and log in again (so the page notices you are the teacher). You should see a **Teacher** button. It opens `admin.html`.

## 6. What students do

They open the reviewer, choose **Create account**, enter their name, email, and password, then log in. After that they can use 専門知識, 共通知識, and the CBT mock exam as before.

- The login screen is English and Japanese.
- The two study modes still show English.
- The CBT mock exam stays Japanese only, with furigana. Nothing in the exam was translated.

Their answers and each finished CBT attempt are saved to their account, and also kept in the browser. If the internet drops, they can keep studying. The latest work uploads when the connection comes back. If they log out while offline, the page warns that the newest answers may not be on the server yet.

Password reset sends a link. They must open that link on the **same phone or computer** they used to ask for the reset.

## 7. What you see on the dashboard

`admin.html` shows each student, last activity (Japan time), 専門 and 共通 progress by category, and every CBT attempt with the score, 合格 / 不合格, and the 専門 / 共通 breakdown. Click a student for the category bars and the attempt list.

The page is not a secret URL. A student who opens it only sees "Teachers only". They still cannot load anyone else's data.

## 8. Publish

This branch does not change the live site. When you are happy with it, merge the pull request into `main`. GitHub Pages will then publish the update to:

https://jun-ejercito.github.io/seisan-kanri-reviewer/

The teacher page will be:

https://jun-ejercito.github.io/seisan-kanri-reviewer/admin.html

Before you merge, the Site URL in step 2 must already be the GitHub Pages address, and `supabase-config.js` on `main` must contain the URL and anon key.

## If something fails

- **"This reviewer is not connected yet"** — `supabase-config.js` is still empty, or the key is the wrong one.
- **"student records are not ready"** — the SQL file in step 3 did not run.
- **Login says email is not confirmed** — Confirm email is still on. Turn it off, or open the mail and click the link.
- **Password reset never comes back** — add the exact site address under Redirect URLs, and open the mail on the same device.
- **You are logged in but there is no Teacher button** — run the admin SQL in step 5, then log out and log in again.
- **A student can see only themselves** — that is correct.

Scores are recorded by the browser and then stored under that student's login. Students cannot edit or view each other's rows. This is a study reviewer, not a locked exam room: a student who rewrites the page could still send a fake score for their own account.
