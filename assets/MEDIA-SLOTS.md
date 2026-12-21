# Zelquen — Before / After media

The two 16:10 frames are intentionally empty in the delivered site.

They are reserved for real product media captured by the owner.
Do not fill them with mock UI, stock images or generated footage.

## Media specifications

| Slot | Type | Element | Recommended size | Format |
| --- | --- | --- | --- | --- |
| before | Image | img | 1600×1000 or 2400×1500 | PNG or WebP, under 400 KB |
| after | Video | video | 1600×1000 | H.264 MP4 or WebM, 5–10 seconds, under 3 MB |

Use a muted screen recording with no audio track.
Capture the same sentence and document in both examples.

## Before

1. Save your screenshot as assets/before.png.
2. Open index.html.
3. Find data-media-slot="before".
4. Remove aria-hidden="true" from the figure.
5. Replace the comment inside the figure with:

```html
<img src="assets/before.png"
     alt="The sentence being typed manually in a text document."
     width="1600"
     height="1000"
     loading="lazy">
```

Adjust the alt text to accurately describe the real screenshot.
Keep both data-media-slot and data-media-kind attributes.

## After

1. Save your recording as assets/after.mp4.
2. Find data-media-slot="after".
3. Remove aria-hidden="true" from the figure.
4. Replace the comment inside the figure with:

```html
<video src="assets/after.mp4"
       width="1600"
       height="1000"
       muted
       loop
       playsinline
       controls
       preload="metadata"
       aria-label="A real Zelquen dictation inserting the sentence into the document.">
</video>
```

Use controls rather than automatic playback to respect reduced-motion
preferences. Add a descriptive text alternative if the footage conveys
information beyond the accompanying bullets.

Keep both data-media-slot and data-media-kind attributes.

## Final check

Open index.html and confirm that both frames sit side by side on desktop,
stack on mobile, retain their 16:10 ratio and produce no console errors.
