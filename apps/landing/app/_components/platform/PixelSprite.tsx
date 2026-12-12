import Image from "next/image";
import "./pixel-sprite.css";

// One of the pixel sprites in public/loadout/sprites/, shown unsmoothed and decorative (say what it means in words beside it).
// The files are 16 by 16 art at twice its size. A layout that needs another size sets --pf-px to 32px times a whole number.
export function PixelSprite({ name, className }: Readonly<{ name: string; className?: string }>) {
  return (
    <Image
      className={className ? `pf-px ${className}` : "pf-px"}
      data-sprite={name}
      src={`/loadout/sprites/${name}.png`}
      alt=""
      width={32}
      height={32}
      unoptimized
    />
  );
}
