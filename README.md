# Aangan

A local portfolio demonstration for fictional luxury residences in India. Prices, addresses, architectural studies, and availability are sample data. Do not submit real personal information. The supplied photographs illustrate design ideas and do not document the named listings.

## Run

Use Node 22.13 or later. Run `npm run setup-admin` in an interactive terminal, choose a unique password and start with `npm start`. Only a salted scrypt verifier is saved in the ignored local .admin-verifier file. To reset access, repeat setup and restart. On an older installation `node credentials.mjs --migrate` converts the original .admin-key once and retires its plaintext contents. Reset the password if it has appeared in logs. Without a verifier the public local demo runs with sign-in disabled.

Open http://127.0.0.1:4545/ and http://127.0.0.1:4545/admin. The app binds to IPv4 loopback. PORT and DB_PATH are optional. The app creates the SQLite schema and migrates older demo IDs on startup. Back up the database before an upgrade and keep it outside public paths.

## Hosting the sample demo

Run the Node application behind a local TLS reverse proxy on a dedicated host. Do not publish this directory on a static host. Set these values in the hosting environment.

- Set `NODE_ENV=production`, `PUBLIC_ORIGIN` to the exact HTTPS origin without a trailing slash and `PRIVACY_EMAIL` to a monitored public address.
- Generate a different password with `npm run setup-admin -- --production`. Save the resulting verifier as `ADMIN_VERIFIER` in protected host settings. Keep the password in your password manager. The production server ignores local credential files.
- Use a private persistent volume dedicated to this portfolio database. Production defaults to portfolio-demo.sqlite. Keep demo, development and any future real enquiry data, backups and credentials separate. Never copy estate.sqlite to production.
- Redirect HTTP to HTTPS at the edge. The loopback TLS proxy must preserve the exact Host, replace X-Forwarded-Proto with https and replace X-Real-IP with a single verified client address. Reject requests for other hosts. Do not trust client-provided forwarding headers. The proxy and app must share a trusted loopback interface. Other network topologies require deliberate integration.
- Use one Node instance with a shared local SQLite file. Limits persist across restarts. Sessions expire after eight hours and restart invalidates them. Keep structured logs restricted, set retention and monitor errors, rate limits and admin changes. Confirm TLS, the session flags, live headers, notification routing and restore procedures at the actual host.

## Retention and requests

Only the supplied sample profiles are accepted. The server verifies a single-use question, limits submissions, assigns fictional email addresses and records the selected property and slot. The confirmation reference appears in Management. Under Viewings use Erase request and confirm to permanently remove that row. Cancellation alone does not erase a record. Requests expire after 30 days. Older rows get 30 days from migration. The app removes expired rows on startup and every minute while running. Private restore copies must stay offline until the operator reapplies erasures by reference, runs expiry cleanup and verifies the result. Expire superseded backup copies within the retention window. This portfolio is not configured for real leads.

## Demo walkthrough

The cover opens automatically and tracks through up to four views per home. Scroll through the arch or use Scroll to enter to reach the interior and floor plan. The header motion control switches the sequence on and off. Reduced motion follows the system by default. Hover over a residence for a second view or a location to hold its preview.

Swipe or use the arrow keys to change covers. Explore a home, save it, expand a photo and drag the floor model vertically. All homes use the same illustrative two-level study. Play a silent property film or switch films below the collection. The four original films have separate film numbers, so edits to photos do not regenerate them. New listings open a photo viewer. Saved homes persist in this browser.

Request a viewing with sample details and a future date in India. Sign in to Management, inspect Viewings and update the request status. Use Homes to create, edit, archive or republish. Add local JPEG, WebP or PNG files to media with simple filenames and refresh Management to extend the image library. Reload the public page for listing changes. Data is seeded from homes.json on the first run only. No external messages, payments or calendar events are generated.

## Testing and scope

GSAP 3.15.1 drives the public site, floor plan and management views. ScrollTrigger ties the arch to scroll position. A GSAP ticker smooths coarse vertical wheel steps and stops at rest. Touch gestures, fine scrolling, form controls, dialogs and reduced motion retain browser scrolling. The browser bundles in `media` are local copies of `gsap.min.js` and `ScrollTrigger.min.js` from `node_modules/gsap/dist`. When updating GSAP, refresh both copies together and preserve the license headers.

With the demo running on port 4545 and the original listings available, run `node motion-check.mjs` for a separate browser check of the camera, transitions, floor plan, location previews and motion control.

Run `node wheel-check.mjs` separately to exercise mouse-wheel entry, reverse, rapid reversal, first property opening, background scroll locking and reduced motion in Chrome at 774 and 1440 pixels. Trace counts include periods with no visual changes. Draw gaps and callback intervals are diagnostics, not guaranteed display frame rates.

Run `node frame-check.mjs` on its own to measure frame intervals and layout counts for the home switch, forward and reverse scroll, collection and panel. It also checks the final image after seven rapid home changes. Measurements use desktop Chrome at desktop and phone viewport sizes. Frame intervals vary with hardware and background load.

Run `node panel-check.mjs` separately to time eight detail openings at each of two viewport sizes. It opens all four homes from the cover and the cards, checks the selected home and image, and confirms the panel closes after each visit. Use the original demo listings for these tests.

For browser checks install dev dependencies with npm ci and have Chrome installed. Run `npm test` for the temporary production-configuration checks followed by the isolated browser walkthrough. Run `node mobile-check.mjs` against the local demo for touch panels at 1× and 2× pixel density. The runner uses port 4582 and a temporary in-memory database. The portfolio demo needs a production hosting, authentication, privacy and security review before accepting real enquiries. Replace the demo assets and content with verified materials before publication.

## Sources

Figtree and Bodoni Moda are locally bundled under their accompanying OFL files. The interactive model uses the Hairline kernel. The four silent MP4 sequences are photographic montages. Local photographs from Unsplash are listed below by filename.

- [9.webp](https://images.unsplash.com/photo-1600585154340-be6161a56a0c)
- [15.webp](https://images.unsplash.com/photo-1600607688969-a5bfcd646154)
- [16.webp](https://images.unsplash.com/photo-1600607688960-e095ff83135c)
- [28.webp](https://images.unsplash.com/photo-1600585154526-990dced4db0d)
- [29.webp](https://images.unsplash.com/photo-1600585154363-67eb9e2e2099)
- [3.webp](https://images.unsplash.com/photo-1600607687920-4e2a09cf159d)
- [10.webp](https://images.unsplash.com/photo-1613490493576-7fde63acd811)
- [1.webp](https://images.unsplash.com/photo-1600607687939-ce8a6c25118c)
- [23.webp](https://images.unsplash.com/photo-1600210492493-0946911123ea)
- [26.webp](https://images.unsplash.com/photo-1600607687644-c7171b42498f)
- [17.webp](https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3)
- [6.webp](https://images.unsplash.com/photo-1600210492486-724fe5c67fb0)
- [22.webp](https://images.unsplash.com/photo-1618221195710-dd6b41faaea6)
- [24.webp](https://images.unsplash.com/photo-1611892440504-42a792e24d32)
- [2.webp](https://images.unsplash.com/photo-1613977257363-707ba9348227)
- [8.webp](https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea)
- [21.webp](https://images.unsplash.com/photo-1615874959474-d609969a20ed)
- [4.webp](https://images.unsplash.com/photo-1613977257592-4871e5fcd7c4)
