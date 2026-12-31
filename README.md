# Our Wedding

A private wedding planner for a couple, with a guest area.

## Try it on this computer
Double-click **Start website.cmd**. The window shows two private setup links, one for the bride and one for the groom. Open each one to create that account. Each link works once. New links are shown at every start until both accounts exist.

All data is in `data/wedding.db`. To back up, stop the site and copy the `data` folder.

## Online with Netlify
`netlify.toml` holds all the settings. Every push to the `main` branch updates the site.

- Only `dist/` is public. It is made by `npm run build`.
- The server runs as a Netlify function (`netlify/functions/api.mjs`).
- Data is stored in Netlify Blobs: the plan in `wedding-data-2`, photos in `wedding-photos-2`. The number is `RESET` in `netlify/functions/api.mjs`; raise it to start again with an empty plan. It stays in place when the site is updated. Preview deploys use separate stores.
- The first save of each day is kept in the same store as `backup/YYYY-MM-DD`.

**First-time setup:** open the site once. Then in Netlify, open the logs of the `api` function to find the Bride and Groom setup links. They last 3 days. If they expire, open the site again for new ones.

Anything saved on this computer does not move online by itself.

## Online with a normal server
Any host that runs the `Dockerfile` and offers a permanent disk at `/data` also works. Set `PUBLIC_URL` to the full https address, run one copy only, and find the setup links in the host's log.

## Guest photos
Guests open the page behind the QR code without logging in. Photos wait for approval, and are kept in the same place as the other photos. Stopping photo sharing cancels the code, including printed signs.

## Lost password
Use a saved reset code on the login page. On a normal server, `npm run reset-link bride` (or `groom`) also prints a new link. That command does not reach data stored on Netlify, so keep the reset codes safe.
## Tests
`npm test` checks the server and permissions. `npm run test:browser` uses Microsoft Edge to test all three roles on desktop and mobile. Both use temporary databases.