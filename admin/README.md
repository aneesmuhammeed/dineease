# DineEase Admin

A small Next.js (App Router) admin panel for the DineEase WhatsApp bot. It reads and edits the same Supabase Postgres database the bot uses.

- **Overview**: bot status, orders today / last 7 days, and a "needs attention" list (failed orders, duplicate DineEase IDs).
- **Users**: search and filter, then edit name, active flag and lunch/dinner reminder times. Reset a conversation, clear saved login, or delete a duplicate user.
- **Orders**: filter by status, meal and date range, search, and export CSV.

Press `/` on Users or Orders to jump to search, `Esc` to close a panel, `Ctrl/Cmd+S` to save in the user panel.

## Why it isn't a purely static site

The database holds user data, so the Supabase **service-role key** must stay on a server. Pages are rendered on Vercel's servers, the browser only gets HTML, and every change goes through a server action that checks the admin session first. The key is never sent to the browser. The password column (`dineEasePassword`) is never read at all; the panel only checks whether one exists.

## Run locally

```bash
cd admin
cp .env.example .env.local   # then fill it in
npm install
npm run dev
```

Open http://localhost:3000. To look around without a database, set `DEMO_MODE=1` and leave `SUPABASE_URL` empty. Changes are not saved in demo mode.

| Variable | What it is |
| --- | --- |
| `SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Same page, the `service_role` / secret key. **Server only.** |
| `ADMIN_PASSWORD` | Password for the login screen |
| `SESSION_SECRET` | Random 32+ characters (`openssl rand -base64 48`) |
| `BOT_URL` | Optional. Your Render URL, shows live WhatsApp status |

## Deploy to Vercel

1. Push the repo, then in Vercel choose **Add New > Project** and import it.
2. Set **Root Directory** to `admin`. Framework preset: Next.js.
3. Add the environment variables above (Production, and Preview if you use it).
4. Deploy. Visit the URL and sign in with `ADMIN_PASSWORD`.

Paste the Supabase key only into Vercel / `.env.local`, never into chat, code or git.

## Lock down the database (recommended)

Tables created by Prisma in Supabase's `public` schema have row-level security off, which means the public `anon` key can read them, including `BaileysAuth` (your WhatsApp session keys) and saved passwords. Turn RLS on; the service-role key used here and the bot's direct Postgres connection both bypass it:

```sql
alter table "Employee" enable row level security;
alter table "ConversationState" enable row level security;
alter table "Booking" enable row level security;
alter table "BaileysAuth" enable row level security;
```

Run it in the Supabase SQL editor, then confirm the bot still connects.

## Security notes

- Login is a single shared password with a signed, httpOnly, 7-day cookie. Failed attempts are slowed by 0.8 s, but there is no hard lockout; use a long password.
- Every server action re-checks the session. Middleware and the layout also check it.
- Pages are `noindex` and sent with `no-store`, `X-Frame-Options: DENY`.
- Lists show the latest 1,000 orders and Supabase's default 1,000-row limit applies to users. Add pagination if you outgrow that.
- Times are shown in India time (Asia/Kolkata). Reminder times you save are compared by the bot using its **server's** clock.
