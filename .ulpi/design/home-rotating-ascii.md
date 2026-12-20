# Homepage rotating ASCII artwork

Status: working brief. The existing industrial field-manual identity remains unchanged.

Replace the five static decorative homepage drawings with slowly rotating Three.js ASCII gear, planet, chip, gift, and builder forms. Reuse the existing renderer and each field’s position, theme, pointer lighting, and original static fallback. The page content and navigation stay unchanged at desktop and mobile widths.

The art is decorative and hidden from assistive technology. Honor Hide ASCII, paused and reduced motion; provide a still fallback when WebGL is unavailable. Render only while visible, dispose resources when unmounted, and avoid layout shifts. Acceptance: each drawing is recognizable in context, rotates when motion is enabled, and leaves content legible in both themes and on narrow screens.
