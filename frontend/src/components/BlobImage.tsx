import { useEffect, useState, CSSProperties } from 'react';

interface Props {
  src: string;
  // Loads the image with credentials and resolves to a temporary blob URL.
  load: (src: string) => Promise<string>;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackText?: string;
}

// Shows an image from a cookie-protected endpoint. The image is fetched as a blob and shown
// through a temporary object URL, which is revoked when the image changes or unmounts.
export default function BlobImage({ src, load, alt, className, style, fallbackText = 'Image unavailable' }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    load(src)
      .then((u) => {
        if (active) {
          objectUrl = u;
          setUrl(u);
        } else {
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, load]);

  if (failed) {
    return (
      <div className={`blob-img-failed ${className ?? ''}`} style={style} role="img" aria-label={fallbackText}>
        {fallbackText}
      </div>
    );
  }
  if (!url) {
    return (
      <div className={`blob-img-loading ${className ?? ''}`} style={style} aria-busy="true">
        Loading image…
      </div>
    );
  }
  return <img className={className} style={style} src={url} alt={alt} />;
}
