# Lotus Link website

The public homepage. Plain HTML, CSS and JavaScript with no build step, so it loads fast on phones and search engines can read it.

- `index.html`: the page, in English.
- `i18n.js`: Sinhala and Tamil for every `data-t` key in the page. Machine-made, like the app's translations, so have a native speaker check it before launch.
- `main.js`: app links, the language switch, the phone menu and the lotus stem in "How it works".
- `styles.css`: brand colours from the app and logo, Marcellus and DM Sans, Noto Sinhala and Tamil.
- `assets/screens/`: app screenshots taken in demo mode (sample data only).

## Try it

```bash
cd website
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Where the buttons go

Every "Open Lotus Link", "Find a carer" and "Apply as a carer" button points at the web app. Set its address once, on the `<html>` tag:

```html
<html lang="en" data-app="/app">
```

`/app` assumes the web build of the Expo app is served from the same domain under `/app`. Use a full address such as `https://app.lotuslink.lk` if it lives on its own subdomain.

## Adding or changing text

1. Change the English in `index.html`. Give any new text a `data-t="some.key"` (or `data-t-alt` for an image description).
2. Add the same key to `i18n.js` with `si` and `ta`.
3. Sinhala conjuncts such as ශ්‍රී and ක්‍රියා need the zero-width joiner; write it as `\u200d`.

## Updating the screenshots

Take them from the demo build (no `.env.local`) at 390 × 844, then save them as 720 px wide WebP files in `assets/screens/`. Never use screenshots of real families, carers or documents.
