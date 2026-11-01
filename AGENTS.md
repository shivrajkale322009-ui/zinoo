# Map zoom precision

- MUST preserve fractional Google Maps zoom values end-to-end in every map view. Never round, floor, ceil, truncate, or snap a camera zoom to an integer when reading, storing, restoring, or calculating with it. Clamp only to the configured minimum and maximum zoom.
- MUST keep `isFractionalZoomEnabled: true` on Google Maps instances that support fractional zoom.
- MUST leave pinch, wheel, and drag zoom behavior to Google Maps; do not add custom `+`/`−` zoom buttons unless the user requests them.
- MUST animate app-controlled zoom changes smoothly with frame-by-frame camera updates, and cancel that animation when the user starts a native map gesture.
- MUST show map zoom readouts to three decimal places, such as `13.159` and `13.197`. Formatting may round for display only; never write the formatted value back to the map.
