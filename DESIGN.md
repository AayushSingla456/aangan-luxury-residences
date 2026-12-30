# Aangan

## Architecture cover
One full-width photograph, edge navigation, ivory Aangan masthead and the property name anchored at the lower left. Keep the foreground house visible. At phone widths group the film and details beneath the title.

## Palette
Paper #f5f3ed, ink #20251f, white #fffcf6, muted #585e55, focus #2b594d. Use warm light pages for reading and dark framing for photographs.

## Type and spacing
Bodoni Moda for the cover and residence names. Figtree for navigation, body copy and data. Gutters grow from 20px to 96px. Use two columns for desktop comparisons and single-column photography on small screens.

## Motion
The camera moves slowly over each photograph for six seconds. Dissolve after the next image is decoded. Keep the doorway and the interior on separate layers so the arch opens without stretching the room. Scrolling stays native and reversible. Pause the camera and films when hidden. Respect system reduced motion and the visitor's explicit choice in the header.

Keep hover feedback under 180 ms. Panels enter with a 12 px rise and a fade. Move each floor as one SVG layer. Keep controls steady during transitions.

## GSAP motion

ScrollTrigger controls a reversible GSAP timeline. The two sides of the doorway scale reciprocally to preserve the proportions of the interior. The next photograph decodes before a dissolve. A single resident floor study stays mounted between visits. The browser prepares details for the selected home during idle time. On smaller devices native touch scrolling still controls the timeline. Form controls and media retain their native behavior.

## GSAP timing check

Local Chrome, 1440 × 900 and 390 × 844. The table reports peak requestAnimationFrame intervals in milliseconds. These figures describe a single test run. The phone-sized viewport used desktop Chrome.

| Action | Desktop peak | Phone-width peak |
| --- | ---: | ---: |
| Next home | 14 | 14 |
| Enter arch | 21 | 7 |
| Reverse arch | 14 | 7 |
| Scroll collection | 14 | 7 |
| Open details | 42 | 7 |

A separate pass opened four homes from the cover and the same four from the listing cards at each size. All 16 opened the intended home. The first desktop opening had one interval of 42 ms. The other 15 peaked at 21 ms or below. This remains a first-open performance limitation. The checks measure animation callbacks, not every physical display refresh.

## Historical baseline before GSAP

The doorway used to change its layout box during a scroll. Its outside frame and inside photograph now move independently with reciprocal transforms. Cards, film and viewing sections no longer recalculate their positions on scroll. The photo viewer keeps the current image in place until the next one decodes. The two floors render once in separate SVG layers.

The following measurements compare two local headless Chrome runs at 1440 × 900. They use requestAnimationFrame intervals and browser layout counts. They do not measure physical display refresh or guarantee a particular frame rate. Use `node frame-check.mjs` to repeat the scenarios.

| Action | Layouts before → after | Intervals over 32 ms before → after | 95th percentile in ms before → after |
| --- | --- | --- | --- |
| Next home | 6 → 4 | 20 → 0 | 55 → 21 |
| Enter arch | 49 → 5 | 14 → 6 | 48 → 35 |
| Reverse arch | 48 → 2 | 7 → 2 | 35 → 28 |
| Scroll collection | 65 → 3 | 9 → 0 | 35 → 21 |
| Open residence | 39 → 8 | 11 → 4 | 49 → 21 |

The longest interval for the arch dropped from 132 to 49 ms. The residence panel had an occasional outlier of 104 ms in the final run, up from 70 ms in the original run. Three follow-up openings peaked at 56 ms. At a 390 × 844 viewport, only the residence panel exceeded 32 ms in the final run. These smaller-screen checks used desktop Chrome at phone dimensions.
