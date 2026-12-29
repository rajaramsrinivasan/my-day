# My Day

A mobile daily journal for lifestyle, medicines and off moments.
Plain HTML, CSS and JavaScript. No build step.

**Never commit journal entries, backup files or screenshots with real data.**

## Publish with GitHub Pages
Repository Settings > Pages > Deploy from a branch > `main`, folder `/ (root)`.
(On a free GitHub account the repository must be public.)
On the iPhone: open the site in Safari > Share > Add to Home Screen.

## Switch on Google Drive backup
1. In Google Cloud Console, create a project and enable the **Google Drive API**.
2. Set up the OAuth consent screen (External, Testing) and add the tester's Gmail address under Test users.
3. Create an OAuth client ID of type **Web application**. Authorised JavaScript origin: `https://<username>.github.io`
4. Paste the client ID into `config.js`.

The app asks only for `drive.file`, so it can see only the file it creates (`my-day.json`).
The person taps "Back up to Google Drive" once per visit; later changes then back up automatically.

## Not built yet
Voice interview.

## Sharing
Doctor and family: Share tab > Save as PDF, or send the short summary.

## Run on a computer
`python3 -m http.server` and open http://localhost:8000
