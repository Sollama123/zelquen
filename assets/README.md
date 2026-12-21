# Zelquen website

A standalone static marketing website for Zelquen 0.1.0.

Product behaviour reference: commit a1b3047.

## Open locally

Double-click index.html or run:

```shell
open index.html
```

There is no build step, package manager or server requirement.

## Files

- `index.html`: page structure, text, metadata and inline SVG icons.
- `styles.css`: responsive layout, colours and accessibility preferences.
- `app.js`: interactive demo, scroll reveal, scroll progress, mobile
  navigation and build-command copying.
- `assets/favicon.svg`: browser icon.
- `assets/og-image.svg`: typographic sharing image.
- `assets/MEDIA-SLOTS.md`: instructions for adding real product media.

## Edit

Use a plain text editor. Keep the file structure intact.

The palette is defined at the beginning of styles.css. There is a
dark-mode block for system dark appearance and a `.band-dark` block for
the sections that stay dark in both themes (hero, demo, Before / After,
privacy, footer). Every colour in the file comes from those tokens.

The demo reads whatever is typed into the "Simulated voice" field
(`#voice` in index.html). Holding the key captures the field, releasing
it types those words into the document exactly as written. An empty
field shows "No speech detected.".

## Privacy

The site does not load external assets, fonts, analytics or libraries.
It does not access the microphone or record audio.

The demo is a simulation: the words in the simulated voice field are
typed into the demo document exactly as written. Nothing is recorded
or transcribed. The simulated clipboard does not write to the system
clipboard.

The separate Copy commands button writes only the displayed build
commands when explicitly clicked. If clipboard access is unavailable,
the commands are selected for manual copying.

The single external link in the build section (Homebrew) is opened only
when a visitor follows it.

## Deployment

Upload the contents of the website folder to any static hosting service.
Keep index.html at the public root and preserve the assets directory.

No install command or build command is required.

Once the public domain is known, social sharing crawlers may require
absolute HTTPS URLs for og:image and twitter:image. Some platforms also
require a PNG rather than an SVG. Export the supplied typographic SVG to
1200×630 PNG and update those metadata values if necessary.

Do not enable the commented download button until a real signed release
exists.

## Pre-publication checks

- Open index.html directly from disk.
- Check the console for errors.
- Confirm only local resources are requested on initial load.
- Test widths of 360, 390, 768, 1024, 1280 and 1440 pixels.
- Test light and dark system appearance.
- Type a sentence into the simulated voice field, hold and release the
  demo key, and confirm the sentence lands exactly as written.
- Clear the voice field, hold and release, and confirm
  "No speech detected." appears.
- Enable reduced motion and confirm the waveform bars stay static, the
  hero line is fully visible and all sections are shown.
- Hold and release the demo key with mouse, touch, Space and Enter.
- Press Escape during listening and transcription.
- Enable copy-only mode and confirm the editor is unchanged.
- Reset during recording and insertion.
- Verify that no stale text appears after resetting.
- Check keyboard navigation, focus rings and VoiceOver announcements.
- Test the mobile menu.
- Confirm Before / After frames remain empty until real media is added.
- Confirm the build commands can be copied.
- Validate metadata and colour contrast before publication.
