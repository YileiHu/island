import type { KeyboardEvent } from "react";

interface GalleryImage {
  src: string;
  alt?: string;
  /** Accessible name of the zoom action; falls back to `alt`. */
  ariaLabel?: string;
}

interface Props {
  images: GalleryImage[];
  className?: string;
  imageClassName?: string;
  /** Makes every image a keyboard-accessible zoom target. */
  onImageClick?: (index: number) => void;
}

const ZOOM_CLASSES = "image-tile-zoom";

/**
 * Horizontal image strip with the native horizontal scrollbar. Pass
 * `onImageClick` to make each image a zoom target.
 */
export default function ImageGallery({
  images,
  className = "",
  imageClassName = "",
  onImageClick,
}: Props) {
  const zoomProps = (index: number) => {
    if (!onImageClick) return {};
    return {
      role: "button" as const,
      tabIndex: 0,
      "aria-label": images[index]?.ariaLabel || images[index]?.alt || undefined,
      onClick: () => onImageClick(index),
      onKeyDown: (event: KeyboardEvent<HTMLImageElement>) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onImageClick(index);
      },
    };
  };
  const zoomClasses = onImageClick ? ` ${ZOOM_CLASSES}` : "";

  if (images.length === 0) return null;
  if (images.length === 1) {
    return (
      <img
        src={images[0].src}
        alt={images[0].alt ?? ""}
        {...zoomProps(0)}
        className={`h-[32vh] w-full rounded-card border border-line/60 bg-elevated object-cover${zoomClasses} ${className} ${imageClassName}`}
      />
    );
  }
  return (
    <div className={`flex w-full min-w-0 gap-3 overflow-x-auto ${className}`}>
      {images.map((image, index) => (
        <img
          key={`${image.src}-${index}`}
          src={image.src}
          alt={image.alt ?? ""}
          {...zoomProps(index)}
          className={`h-[32vh] w-auto max-w-none flex-none rounded-card border border-line/60 bg-elevated object-cover${zoomClasses} ${imageClassName}`}
        />
      ))}
    </div>
  );
}
