# End-to-end browser checks

`npm run test:e2e` (from the project root) drives a headless Microsoft Edge (or Chrome) through LifeLink:
every page for all five roles, sign-in security, the full request workflow (create → verify → donors
notified → live notification → donor accepts → hospital fulfils → donation recorded), staged escalation to
blood banks, inventory, shortage alerts, admin tools, camps, reports and LifeBot.

Requirements: MongoDB running on `127.0.0.1:27017`, Edge or Chrome installed, and `npm install` run in the
project root (for `playwright-core`).

The runner starts its own API on port 4100 with the `lifelink_e2e` database and a Vite server on port 5301,
then stops them and drops that database. Your normal dev servers and the `lifelink` database are not touched.
Screenshots are written to a unique `e2e/screenshots/run-<timestamp>/` folder (git-ignored). The runner does not remove prior screenshots.

The LifeBot check expects `GROQ_API_KEY` in `server/.env`; without it LifeBot answers in fallback mode and that
one check fails.
