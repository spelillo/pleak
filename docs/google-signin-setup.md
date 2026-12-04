# Setting up Google Sign-In

Like the Apps Script deploy, this is one-time manual setup in your own
Google account — Google's OAuth consent flow has to be clicked through by a
human. Takes about 5 minutes.

## 1. Create an OAuth client ID

1. Go to the [Google Cloud Console credentials page](https://console.cloud.google.com/apis/credentials).
2. Create a project if you don't already have one (top-left project picker →
   New Project).
3. Click **Create Credentials → OAuth client ID**.
4. If prompted, configure the **OAuth consent screen** first:
   - User type: **External**.
   - Fill in the required app name, support email, and developer email.
   - You can leave scopes as defaults — Sign In With Google only needs the
     default `email`/`profile` scopes.
   - Sign-in is open to any Google account, so click **Publish App** to move
     the consent screen out of "Testing." While it's still in Testing,
     Google itself blocks any account that isn't explicitly added under
     **Test users**, regardless of what the app's own code allows.
5. Back on **Create OAuth client ID**:
   - Application type: **Web application**.
   - Name: anything, e.g. "Pleak".
   - **Authorized JavaScript origins**: add both
     - `http://localhost:5173` (Vite's dev server)
     - your GitHub Pages URL, e.g. `https://<your-username>.github.io`
   - Leave **Authorized redirect URIs** empty — Sign In With Google's token
     flow doesn't use redirects.
6. Click **Create**. Copy the **Client ID** shown (ends in
   `.apps.googleusercontent.com`).

## 2. Wire it into the frontend

1. In `pleak-app/.env.local`, set:
   ```
   VITE_GOOGLE_CLIENT_ID=<the client ID you copied>
   ```
2. Restart `npm run dev` if it was already running.

## 3. Wire it into the backend

1. In the Apps Script editor's `Config.gs` file, set:
   ```js
   var GOOGLE_CLIENT_ID = '<the same client ID>';
   ```
2. Save, then create a new deployment version (Deploy → Manage deployments
   → edit (pencil) → New version → Deploy) so the change goes live.

Any Google account with a verified email can sign in — there's no allowlist.
A new account is created automatically on first sign-in.
