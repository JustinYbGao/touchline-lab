# Football visual direction

Implemented 2026-11-24 for the existing coaching workflow. English interface, concise default views, existing AI and simulation behavior retained.

## Reference and observed evidence

Primary reference: [GOALS](https://playgoals.com/en), inspected live with REA and browser DOM/screenshot inspection. [UFL](https://www.uflgame.com/) was also considered during discovery; GOALS supplied the chosen visual direction.

REA operation: `capture_browser_scenario`, launch Chromium, navigate to the public home page, wait for the visible `h1`, retain network events and selected response bodies. Evidence ID: `ev_c15a2e4a299f15c55e66f965dc7190eef632ae8945126f07873bf0af22384d68`.

- Observed font requests: Trim Poster Goals compressed/italic, Helvetica Now Display, IBM Plex Mono, Inter.
- Retained CSS response: 3,996 bytes, SHA-256 `e53373f2019f2a35eb8d90f5652625d1491a329756041a28dc4fed81e956c214`. Its font-face rules confirm separate compressed, compressed italic, slim-number and heavy display faces.
- Browser-computed hero type: Trim Poster Goals at 132px with 105.6px line height; body background RGB(41, 48, 55).
- Visually observed: large condensed uppercase typography, acidic green accents, diagonal button corners, full-width stadium footage and a fine horizontal texture.
- DOM inspection confirmed muted, looping, autoplay video elements. REA recorded the public gameplay media requests. No exact animation timing was inferred from network request order.
- REA captured 448 events and reported that its owned browser process was terminated. Some response bodies were unavailable or unfinished; this is not a complete site reconstruction.

## Applied design

- Night-match shell, locally hosted display and UI fonts, restrained chartreuse actions.
- Original SVG jersey with the active scene's focus-player number; notebook and session counts come from existing data. No invented player ratings.
- Original floodlight frame around the actual SVG pitch. Only the non-editable training setup has a shallow visual perspective; editable coordinates and simulation frames are untouched.
- Broadcast-style option cards: the existing shot/turnover/retained counts control the displayed values and segmented bars. These are simulated outcomes, not real match probabilities.
- Hover feedback and short entry transitions; reduced-motion override and print-specific cleanup.

The reference site's branded graphics, proprietary fonts, logos and videos are not bundled. All visual elements were recreated for Touchline.

## Assets

- `public/fonts/BarlowCondensed-ExtraBold.ttf` and `public/fonts/DMSans-Variable.ttf`: Google Fonts, accompanying OFL license files retained. [Barlow Condensed source](https://github.com/google/fonts/tree/main/ofl/barlowcondensed), [DM Sans source](https://github.com/google/fonts/tree/main/ofl/dmsans).
- `public/images/football-night.webp`: original decorative campaign art, generated with the built-in imagegen tool, then encoded as a 209,470-byte WebP. It is used only on the entry screen, not as a portrait of the player in a case.

Generation prompt:

> Use case: stylized-concept. Create a premium original football (soccer) sports campaign artwork for the hero of a tactical coaching web application. Landscape 3:2 composition. A single generic adult athletic football player seen from behind and side, in a clean unbranded dark charcoal kit with electric chartreuse trim, sprinting with a football at the feet on a wet night pitch. Dramatic sharp rim light, luminous lime stadium floodlights, deep near-black background, fine rain and a little atmospheric haze, high-end editorial sports photography mixed with realistic 3D art. Player occupies the RIGHT HALF, complete legs and football visible; the LEFT HALF is dark open negative space with subtle grass and distant lights for interface text overlay. Low camera angle. Strong diagonal energy, sophisticated, punchy contrast, sharply rendered football boots and ball, no purple. No writing, no letters, no numbers, no logos, no sponsors, no visible recognizable face, no UI, no watermark. Deliver image asset only.

## Verification

- TypeScript and production build passed; 172 tests across 16 files passed.
- Browser checks cover option selection, simulated playback, practice-phase switching, navigation into the session log, responsive layouts and loaded local font/image assets.
