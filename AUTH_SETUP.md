# Recipe Vault authentication and sync

The app is a static GitHub Pages single-page app. The login gate hides and prevents loading the recipe UI until Supabase confirms the user's session. The public bundled recipes.json remains publicly downloadable; only account changes in Supabase are confidential. A private hosted catalogue would require moving that file behind authenticated storage and removing the public repository/history access.

## Production setup
- Existing project: srkmqaprzqgvwsnzofhi. The isolated recipe_vault_state table and RLS policies are defined in setup.sql (already applied to the connected project; do not rerun blindly).
- Auth > URL Configuration: add the exact redirect URL https://srhbookbuild.github.io/recipe-vault/ (preserve the existing MacroFit Site URL and redirect URLs). If using index.html explicitly, also allow that exact path. Do not enable broad wildcards.
- Existing verified email accounts may sign in via a magic link (new accounts are not automatically created). The app has its own browser session storage key, so signing out locally does not sign out all devices or apps.
- Only a Supabase publishable key is included in client-side code; never add a service-role key.
- The app refreshes cloud changes on focus or every 20 seconds while visible. Independent saves are protected by revision checks; simultaneous edits prompt users to retry. Offline saves are not silently accepted.
- On the first login from a device with old local storage, use Import previous browser data only if the data belongs to the signed-in account. Existing cloud entries take priority; old local data remains intact. Repeat on other devices if needed. Export JSON beforehand for an additional backup.
- Before publishing: perform real magic-link sign-in with the existing account, check the redirect returns to Recipe Vault, import on a device with local data, make a recipe/title/grocery edit and check another device, test sign-out and expired-session handling. Browser smoke test uses mocked auth and data (python test_browser.py; requires Playwright and a compatible Chromium installation).
