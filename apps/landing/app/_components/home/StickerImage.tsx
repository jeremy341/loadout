"use client";

import Image, { type ImageProps } from "next/image";

// A prize sticker. The halftone over it (home-zine.css) is masked by the sticker's own picture. The mask takes the file the <img>
// has already loaded, at the size the browser chose, so the full-size original is never fetched a second time.
export function StickerImage({ alt, ...props }: ImageProps) {
  return (
    <Image
      {...props}
      alt={alt}
      onLoad={(event) => {
        const image = event.currentTarget;
        image.parentElement?.style.setProperty("--mask", `url("${image.currentSrc}")`);
      }}
    />
  );
}
