# Lotus Link website

The public homepage. Plain HTML, CSS and JavaScript with no build step and no libraries.

- `index.html`: the homepage. One scene, about 200 words. Everything longer lives in `questions.html`.
- `404.html`: what an address that doesn't exist shows. Vercel finds it by its name.
- `scene.js`: the pond, drawn live with WebGL2: the wall, the water, the lily pads and a lotus that opens as you scroll. `WIDE` and `TALL` at the top hold one camera shot per part of the page (computers, then phones).
- `main.js`: app links, language switch, the loading page, the words arriving, and driving the pond.
- `styles.css`: colours from the logo, Gilda Display (the logo's lettering) and Instrument Sans.
- `i18n.js`: Sinhala and Tamil for every `data-t` key. Machine-made, like the app's, so have a native speaker check it before launch.
- `assets/pond.webp`, `assets/pond-tall.webp`: still pictures of the first shot. They show before the live scene is ready, and stay if the browser can't draw it.
- `assets/petal*.webp`, `leaf.webp`, `leaf-relief.webp`, `floor-light.webp`: the petals and leaves with their veins, and shadows worked out beforehand by `scripts/lotus-bake`. Run that again after changing the flower.
- `assets/fonts/`: hosted here, so no request goes to Google. All under the SIL Open Font License.

## The loading page

On a visit or a refresh the logo opens on a plain wall while the pond loads, and its arch draws itself as far as the loading has come. Then the arch becomes a round window with the real flower in it, and the window grows over the whole page. About four seconds in all on a fast connection; scrolling, tapping or a key press makes it faster.

- `index.html` decides: the script at the top adds `loading` to the page, but not when someone comes back from another page of this site. The logo is in `#load`.
- `styles.css` moves the logo (`.load`), by transform and opacity only, so it stays smooth while the scripts are busy.
- `main.js` runs it (`arrive`, `door` and `leave`), and `scene.js` draws the window (`DOOR_F`) and the camera's first steps.

It never holds the page up for long: after seven seconds of waiting the page fades in with the still picture, and the live pond follows when it is ready. The page also simply fades in without WebGL, on a very slow device, and for people who ask for less motion. If a script is missing, the timer at the top of `index.html` opens the page.

## Smoothness

The wall and water are soft, so they are drawn at under half size and enlarged; only the flower and leaves are drawn sharp. `main.js` times its own frames. If they run late it draws fewer pixels, then turns off the live blur (`.lite` in `styles.css`). When nobody is scrolling it draws every second frame. People who ask for less motion get still pictures that change only as they scroll.

## Try it

```bash
cd website
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Where the buttons go

Every button to the app uses `data-app` on the `<html>` tag. `/app` assumes the web app is on the same domain; use a full address such as `https://app.lotuslink.lk` if it moves.

## Adding or changing text

1. Change the English in the page. Give any new text a `data-t="some.key"`.
2. Add the same key to `i18n.js` with `si` and `ta`.
3. Sinhala conjuncts such as ශ්‍රී and ක්‍රියා need the zero-width joiner; write it as `\u200d`.

The cards marked "Sample" are made-up examples of what the app shows. Never put a real family, carer or document on this page.
