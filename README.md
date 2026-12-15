# Gentleman's Garage — Where Heritage Meets Intelligence

A cinematic, static website for a private classic car garage that unites automotive heritage,
handcraft, artificial intelligence and wine experiences.

**Live:** https://mt0726haw.github.io/Gentlemangarage_homepage/

No build step, no backend, no paid tools — it runs as-is on GitHub Pages.

## Structure

```
├── index.html              # Homepage (cinematic hero + all sections)
├── css/style.css           # Design system + all styles (home & sub pages)
├── js/main.js              # Shared: nav, mobile menu, reveals, forms, booking toggle, page transitions
├── js/home.js              # Homepage choreography (GSAP ScrollTrigger)
├── pages/                  # about, services, gallery, contact, booking (access-gated)
├── assets/
│   ├── images/hero/        # 01-dark-silhouette, 02-headlights, 03-garage-reveal (+ -1280, -portrait)
│   ├── images/details/     # 04-chrome, grille, headlamp, profile
│   ├── images/technology/  # 06-digital-twin
│   ├── images/experience/  # 07-vineyard, 08-automotive-event, 09-trunk-cellar, 10-wine-tasting
│   ├── video/              # vineyard-tour.mp4 (compressed)
│   ├── fonts/              # Cormorant Garamond + Manrope, self-hosted (OFL)
│   ├── icons/favicon.svg
│   └── vendor/             # gsap.min.js, ScrollTrigger.min.js (GSAP 3.15, free licence)
├── images/, videos/        # Original source media (input for the asset pipeline)
└── tools/build_assets.py   # Regenerates all optimised WebP/MP4 assets
```

## Design system

| Token | Value |
|---|---|
| Obsidian Black | `#080808` |
| Graphite | `#181818` |
| Champagne Gold | `#C5A572` |
| Ivory White | `#F4F0E8` |
| Deep Burgundy | `#482126` |

Headlines: *Cormorant Garamond* · technical/UI text: *Manrope*. Both are self-hosted
(no requests to Google — GDPR-friendly). Tokens live at the top of `css/style.css`.

## The cinematic hero

The hero is pinned for ~400vh of scroll (≈260vh on phones/touch) and scrubbed entirely by
scroll position — nothing plays on its own, and every step reverses when scrolling back.

| Progress | Phase |
|---|---|
| 0–10 % | Darkness, monogram, "Every legend begins in darkness." |
| 10–30 % | Silhouette appears, warm reflections sweep the body, gentle zoom |
| 30–50 % | Headlamps light up, garage becomes visible, light shafts + dust |
| 50–75 % | Full reveal, slow camera move, monogram + headline animation |
| 75–100 % | Camera pushes through the windscreen, headline fades, the interior takes over |

After the hero, a pinned **statement scene** keeps the camera inside the car while oversized
type slides across in opposite directions. On desktop the **Collection** becomes a pinned
showroom: scrolling switches between six views (with snapping); thumbnails and arrows jump to
the matching scroll position.

**Exact alignment:** the landscape hero frames are all derived from the *same* photograph
(`images/traction_dark_garage.png`; phones use `images/garage_oldtimer.jpg`) by `tools/build_assets.py` (lamp masks + tone curves), so they
overlay pixel-perfectly. Light glows are positioned in image coordinates on a cover-sized
"plate", so they stay on the headlamps at every viewport size.

### Regenerating assets

```bash
pip install opencv-python pillow numpy   # ffmpeg must be on PATH for the video
python3 tools/build_assets.py
```

Missing source images are **not** faked. The interior (`details/05-interior.webp`) comes from
`images/traction_interior.png`.

## Sound

`js/sound.js` generates an original score live with the Web Audio API — no audio files,
no licences, and no noise sources at all (pure tones only, dark reverb). It is **off by
default** and starts only when the visitor taps *Sound* (nav or hero).

- **Darkness:** soft jazz chords (rootless voicings) from pure sine tones
- **Headlamps (≈31 % of the hero):** the playing chord blooms open with an unhurried bell
  line; then a walking bass fades in, followed by piano comping (Charleston rhythm), a ride
  cymbal built from tones (no noise) and short improvised vibraphone phrases. It follows an
  original swung ii–V–I–VI cycle in D at 84 bpm. Scrolling back fades the groove out.
- **Vineyard:** chords open up and brighten, the groove gets lighter
- **Level:** overall volume is set by `VOLUME` at the top of `js/sound.js`

On phones the mix is lifted an octave and the bass is filtered, because small speakers
can't play it. On iOS the page requests a playback audio session, so sound also plays with
the silent switch on. Audio pauses when the tab is hidden.

## Accessibility & performance

- Semantic landmarks, skip link, visible focus styles, real `<h1>`, alt texts
- `prefers-reduced-motion`: no pinning or scrubbing — the hero is shown fully revealed
- Touch / small screens: shorter hero, no particle canvas, swipeable experience carousel
- Without JavaScript the full content is visible
- Critical hero frames and fonts are preloaded; everything else is lazy-loaded WebP

## Booking page activation (unchanged)

`pages/booking.html` is access-gated:

1. URL parameter: `booking.html?key=gentleman2026`
2. localStorage: `localStorage.setItem('gg_booking_key', 'gentleman2026')`
3. Manual input on the page

Change the key via `VALID_KEY` in `pages/booking.html`.
Show the booking teaser in the homepage contact section with `?booking=on` or
`localStorage.setItem('gg_booking_enabled', 'true')`.

## Forms

GitHub Pages has no backend. Forms validate locally and acknowledge the enquiry.
To actually receive messages, add an `action` attribute with a form endpoint
(e.g. Formspree) to the `<form>` — `js/main.js` then submits it via `fetch`.

## Content notes

- Features in *Heritage Meets Intelligence* and the Trunk Cellar are labelled **Concept** or
  **Vision** — they are not yet available.
- Journal entries are teasers marked *Forthcoming* (no article pages yet, so no dead links).
- All imagery is AI-generated; the footer says so.

## License

All rights reserved — Gentleman's Garage. Fonts: SIL Open Font License (see `assets/fonts/`).
GSAP: GreenSock standard licence (free).
