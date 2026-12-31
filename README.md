# Lounge

A cinematic way to browse [Stash](https://stashapp.cc). Lounge gives Stash a streaming-service style home page,
Performers and Categories pages with live previews, rich performer profiles, a full-screen player, Ambient mode
and a TV layout, plus an optional matching look for the rest of Stash.

**Lounge Tidy** is an optional add-on that uses AI models running on *your own* hardware to suggest clean titles,
title untitled scenes, skip studio intros, and power **After dark**, an optional adults-only view of
your own library: its pictures are frames picked from your videos, and its titles are written by the AI model you run.
Lounge comes with no media of its own, and nothing is sent to any outside service.

> **AI disclosure.** Built by a software developer using AI tools.
> This plugin was made using AI-generated code. Review the code and permissions carefully
> before installing. Use it at your own risk.

## Install

1. In Stash, open **Settings → Plugins → Available plugins → Add source**.
2. Name: `Lounge`, Source URL: `https://spareloop.github.io/lounge/index.yml`
3. Install **Lounge**. Install **Lounge Tidy** too if you want the AI features.
4. Reload Stash. Lounge appears in the navigation bar; its settings are under the gear on any Lounge page,
   or **Settings → Plugins → Lounge**.

**For the best experience, turn on two settings.** Lounge offers both the first time you open it; they're also behind the
gear on any Lounge page:

- **Home page → Open Lounge as Stash's home page**, so Stash starts on Lounge. Stash's own front page stays one click away.
- **Look → Use the Lounge look across all of Stash**, so every other page matches.

From the welcome card they apply to every device. Changes made in the settings stay on that device, unless you choose
**Use on every device**.

Requires Stash v0.32 or newer. Lounge Tidy also needs Python 3 (as for any Python plugin in Stash).

## What you need for each feature

Lounge itself needs nothing extra. Lounge's settings have a **Features & hardware** section that checks what's installed and
tells you what's missing.

| Feature | Needs |
|---|---|
| Home page, Performers, Categories, profiles, player, Ambient, TV layout, site-wide look | Nothing extra |
| Skip studio intros | Lounge Tidy (no AI; uses the ffmpeg that comes with Stash) |
| Better titles | Lounge Tidy + a **text model** on an AI server you run |
| Titles for untitled scenes | Lounge Tidy + a **vision model** (one that can see images) |
| After dark look | Nothing extra (press Shift+D) |
| After dark pictures and titles | Lounge Tidy + a vision model and a text model |
| Full-body pictures (outside After dark) | The Performers Toolkit plugin |
| "Find a photo" for performers | The Performer Image Search plugin |

See **[docs/HARDWARE.md](docs/HARDWARE.md)** for what hardware each AI feature needs and what to do if you don't
have a graphics card, and **[docs/AI-SERVERS.md](docs/AI-SERVERS.md)** for setting up Ollama, LM Studio and others.

## Features

- **Home page:** a rotating featured scene with its video playing, then rows: Continue watching, Because you
  watched, Recently added, Performer of the day, More with performers you watch, your categories, Rediscover,
  Top rated, Favourite performers and Galleries. Reorder or hide any of them; pin scenes to feature.
- **Performers:** stacked, grid or shelves layouts, picture sizes, filters (not watched lately, unrated, new
  scenes, needs a photo, country, hair, age), sorts, an A–Z rail, Surprise me, hover clips, quick rating and
  favourites, Compare (2–3 performers side by side), Performer of the week, keyboard control.
- **Profiles:** a full-bleed reel of the performer's best moments, facts, scenes, galleries and "together with".
- **Player:** fills the window (full screen with F), skips intros, resumes, saves progress to Stash, asks for a rating and offers what's next.
  Works with keyboard, mouse, touch and TV remotes.
- **Ambient:** full-screen previews one after another, with a soft atmosphere, for having on in the background.
- **TV layout:** made for a TV and remote, in any browser.
- **Look:** choose an accent colour; optionally restyle all of Stash to match.
- **Settings per device**, with one button to apply them to every device.
- **Family mode**, for a library the whole household uses: one switch (Settings → Family mode) that hides the adult
  features and wording on every device (performers become people, scenes become videos) and has Lounge Tidy write clean titles.
  Stash's own menu follows, through its custom localisation; wording you've set there yourself is left alone, and
  switching Family mode off takes back only what was added. It changes what Lounge offers and says,
  not what's in the library, and it isn't a lock: anyone who can open the settings can switch it off.

With **Lounge Tidy**:

- **Tidy up page:** review AI title suggestions and detected intros; nothing changes until you approve it.
- **After dark** (off by default, per device, Shift+D): an adults-only view of your own library with a red-black
  look. Pictures are frames picked from your videos, and titles and descriptions are written by your AI model from what's
  already in your library. They show only in Lounge while After dark is on, and Stash's own data is never changed.

## Privacy

Lounge runs entirely in your browser and your Stash. Lounge Tidy talks only to the AI server address you give it
(by default it looks on the Stash computer and the Docker host). Nothing is sent to the developer or anyone else.

## Screenshots

![Home page](docs/images/home.jpg)

![Performers page](docs/images/performers.jpg)

![A performer’s profile](docs/images/profile.jpg)

![The player](docs/images/player.jpg)

![Categories page](docs/images/categories.jpg)

![Compare](docs/images/compare.jpg)

![Settings](docs/images/settings.jpg)

![TV layout](docs/images/tv.jpg)

Pictures: *Big Buck Bunny*, *Sintel*, *Tears of Steel* and *Elephants Dream*, © Blender Foundation, CC BY 3.0. The people
named are made up.

## Support

In Lounge, open the settings (the gear) and choose **Report a problem**. It collects the technical details, leaves out
anything private, and opens the form here with them filled in. Or go to
https://github.com/spareloop/lounge/issues, or post in the Lounge topic on the Stash forum.

## Licence

[AGPL-3.0](LICENSE). Contributions are welcome under the same licence.

The fonts, Newsreader and Instrument Sans, are under the SIL Open Font Licence; the licence texts are next to them in
`plugins/lounge/assets/fonts/`.

## Development

`npm install`, then `npm run build` (or `npm run dev` to watch). `dist/plugins/` is what Stash loads;
`dist/source/` is an installable plugin source. `npm test` runs the logic tests, `npm run check` the type check.
