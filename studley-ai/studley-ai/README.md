# Studley AI

Studley AI is a React, TypeScript, Vite, and Node.js study app. Supabase
provides authentication, private file storage, and the PostgreSQL data layer.
The Node.js API verifies signed-in users and proxies AI Tutor calls to
OpenRouter or Groq. Private API keys stay on the server and are never included
in browser code.

## Run the frontend

1. Install packages in Windows PowerShell:

   ```powershell
   npm.cmd install
   ```

2. Copy `.env.example` to `.env.local` if the project settings have not already
   been added:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's URL
   and publishable/anon key. These are public client settings. Never put a
   OpenRouter/Groq key or Supabase service-role key in a `VITE_` variable.
4. Start Vite:

   ```powershell
   npm.cmd run dev
   ```

`.env.local` is ignored by Git. Restart Vite after changing it.

## Supabase setup

The app's migrations create user-scoped tables and RLS policies, profiles,
settings, rate limits, and private `study-materials` / `study-audio` buckets.
Apply them to the linked project:

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref YOUR_PROJECT_REF
npx.cmd supabase db push
```

The project reference is the short identifier in the Supabase project URL.
Enable email/password under **Authentication → Providers**, set the app's site
URL and allowed redirect URLs, and configure email confirmation to match your
desired sign-up flow.

### Authentication

Sign-up, sign-in, persistent sessions, password-reset email, password update,
protected app access, profile display-name editing, and sign-out use Supabase
Auth. Create your own account in the app; do not share passwords or reset
links. The account screens cannot complete sign-up/login until Supabase Auth
is configured for the project.

### YouTube caption imports

The Library can import a transcript only when the connected Google account has
permission to manage the video. The app uses Google's official YouTube Data API
caption listing and download endpoints; it does not scrape captions or bypass
video access restrictions. The downloaded transcript is saved as a `.txt`
material in the user's library.

To configure this integration:

1. In Google Cloud, enable **YouTube Data API v3** and configure the OAuth
   consent screen for your app. Google may require consent-screen verification
   or restrict access to listed test users while the app is in testing.
2. Create a Google OAuth web client. Add
   `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` as an authorized
   redirect URI.
3. In Supabase, enable the Google provider and enter that OAuth client's ID and
   secret. Keep the secret in the provider settings; never put it in frontend
   environment variables or chat.
4. Add your app's local and deployed URLs to Supabase's allowed redirect URLs.
   In My Library, choose **Connect Google** and approve YouTube captions access.

If the Google identity is already linked to the signed-in Supabase account,
**Reconnect Google** requests the YouTube permission again. Google access can
expire; reconnect when prompted. A video without downloadable captions, a
disabled YouTube Data API, or an account without video-management permission
will produce an error instead of a placeholder transcript.

### Cloud study library

After migrations are applied and a user is signed in, supported files are
uploaded to the private `study-materials` bucket and indexed in
`public.study_materials`. The UI shows upload progress and distinguishes
private cloud files from files saved in this browser's IndexedDB. Downloads
and deletions use the signed-in user's session and user-scoped RLS/Storage
policies. Supported formats are PDF, PPT/PPTX, DOC/DOCX, TXT, JPG/PNG,
MP3/WAV, and MP4, up to 50 MB per file.

If cloud storage cannot be reached, the app reports the failure and attempts
to save the file locally. It does not report a cloud upload as successful in
that case. Local files remain on the device until removed or site data is
cleared; they are not automatically copied to cloud storage.

## Run the Node.js backend locally

Use Node.js 22.9 or newer. Copy the server environment template:

```powershell
Copy-Item .env.server.example .env.server
```

Edit `.env.server` in VS Code. Fill in the Supabase project URL and publishable
key from `.env.local`, the Supabase **service-role** key from your project's
API settings, and your provider key. To use OpenRouter, set
`OPENROUTER_API_KEY` to your key and `AI_PROVIDER=openrouter`; choose an
available free model ID as `OPENROUTER_MODEL` (the server requires you to set
it explicitly to avoid silently selecting a potentially paid model). Check
the current model IDs at [OpenRouter Models](https://openrouter.ai/models) and
select one marked free. The server automatically selects OpenRouter when its
key is set and `AI_PROVIDER` is omitted. Alternatively, set `AI_PROVIDER=groq`
and use `GROQ_API_KEY` and
`GROQ_MODEL`. Keep these keys private: never use `VITE_` variable names or
send keys in chat. `.env.server` is ignored by Git.

For local development, open two PowerShell terminals in the nested project
folder (`studley-ai\studley-ai`):

```powershell
# Terminal 1: Node.js API
npm.cmd run server:dev
```

```powershell
# Terminal 2: Vite frontend
npm.cmd run dev
```

Open the localhost URL printed by Vite. Its `/api` requests are proxied to
Node.js on port 3001. Check that the backend is available at
`http://localhost:3001/api/health`.

For a single-process production run:

```powershell
npm.cmd run build
npm.cmd start
```

The Node.js server serves the built frontend and the API on the same origin.
Set `PORT` if the hosting platform provides a different port.

The API validates Supabase access tokens, checks the permanent AI Tutor
unlock, enforces the database rate limit, and streams responses from the
configured AI provider. Set `OPENROUTER_MODEL` or `GROQ_MODEL` to a model
available to the selected provider. OpenRouter model availability and pricing
are set by OpenRouter; check the model listing and pricing before use. The
rate-limit migration
(`20261107000000_ai_chat_rate_limits.sql`) and Rupeeya migration
(`20261116000000_rupeeya_focus_challenges.sql`) must be applied in Supabase.
Chat history is kept only in the current page session. Tutor answers are not
grounded in uploaded files yet.

## Focus tools and Rupeeya

The Focus & Rupeeya page provides a stopwatch, countdown timer, custom
30-minute-increment challenges, and an account wallet. A completed 30 minutes
earns 10 Rupeeya; challenge duration determines its reward. The database
validates session start times and challenge completion, records transactions,
and prevents client-side balance edits. Rupeeya currently buys permanent AI
Tutor access for 30. Other AI features are not purchasable until their
generation services are implemented; their future prices will stay between
10 and 300 Rupeeya.

Apply `supabase/migrations/20261116000000_rupeeya_focus_challenges.sql` after
the existing migrations. It creates private wallet/challenge/session tables
and authenticated RPCs. The Node.js API checks the permanent Tutor unlock
server-side.

## Current backend coverage

- **Available in code:** Supabase authentication screens and protected app
  access; profile display-name editing; cloud file upload/download/deletion
  with local fallback; Node.js API for the OpenRouter/Groq Tutor and authenticated
  YouTube caption imports; Supabase-backed focus sessions, challenges, Rupeeya
  wallet, and permanent AI Tutor purchase.
- **Requires project setup:** Configure Supabase Auth, Google OAuth and the
  YouTube Data API, server environment, apply database migrations, and
  configure the Node.js hosting environment.
- **Not implemented yet:** Document extraction/transcription and retrieval
  grounded in materials; AI-generated flashcards, quizzes, notes, mind maps,
  and podcasts; cloud notes and study analytics; study-session tracking.
- Flashcards and quizzes remain clearly labeled sample interactions. Local
  note drafts and theme preferences are browser-only.

## Checks

```powershell
npm.cmd run build
npm.cmd run lint
```
