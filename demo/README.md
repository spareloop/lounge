# Demo library

A work-safe Stash library for developing and testing Lounge, and for
screenshots. Nothing here comes from a real library.

```bash
proj shell lounge                 # or: echo '<cmd>' | proj shell lounge
npm run demo:init                 # once: config for the demo Stash, then `proj restart lounge`
npm run demo:media                # download the films and cut ~58 scenes (add `-- --small` for 12)
npm run demo:seed                 # scan, generate previews, add metadata
```


## What's in it

- Scenes cut from the Blender Foundation open movies: *Big Buck Bunny*,
  *Sintel*, *Tears of Steel* and *Elephants Dream*. © Blender Foundation,
  CC-BY 3.0 (www.bigbuckbunny.org, www.sintel.org, mango.blender.org,
  orange.blender.org). Credit them in anything published with these images.
- Invented studios, performers and titles (`catalog.mjs`). Performer
  portraits are crops from the films.
- Deliberate mess for Tidy up to work on: shouty titles with emoji, scenes
  with no title and meaningless file names (`FILE0123.MP4`, `VID_2019…`,
  `CleverBlueOtter.mp4`), studio intros (4–7 s) and a 3 s "Clipstream"
  bumper shared across studios.

`demo/media`, `demo/config` and `demo/state` are git-ignored.
