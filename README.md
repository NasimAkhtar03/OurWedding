# Our Wedding

A private wedding planner for a couple, with a guest area.

## Try it on this computer
Double-click **Start website.cmd**. The window shows two private setup links, one for the bride and one for the groom. Open each one to create that account. Each link works once. New links are shown at every start until both accounts exist.

All data is in `data/wedding.db`. To back up, stop the site and copy the `data` folder.

## Put it online
Use any host that runs a Dockerfile **and offers a permanent disk**. Run a single copy of the app.

1. Deploy this folder. Attach a permanent disk at `/data`.
2. Set `PUBLIC_URL` to the site's full https address. This also turns on secure cookies.
3. Open the host's log to find the two setup links.
4. Turn on the host's disk backups.

| Setting | Meaning | Default |
|---|---|---|
| `PUBLIC_URL` | Address people use | `http://localhost:3000` |
| `PORT` | Port to listen on | `3000` |
| `DATA_DIR` | Folder for the database | `data` (`/data` in Docker) |
| `TRUST_PROXY` | `1` when behind a host's proxy, so login limits count real visitors | off (`1` in Docker) |

Anything saved on this computer does not move online by itself.

## Lost password
Use a saved reset code on the login page. If those are lost too, run `npm run reset-link bride` (or `groom`) where the site is running, and open the link it prints.

## Tests
`npm test` checks the server and permissions. `npm run test:browser` uses Microsoft Edge to test all three roles on desktop and mobile. Both use temporary databases.