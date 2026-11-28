import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { fetchProtectedBlobUrl } from '../lib/api.ts';

interface ProtectedImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
}

export function ProtectedImage({ src, alt, ...rest }: ProtectedImageProps) {
  const isInline = src.startsWith('blob:') || src.startsWith('data:');
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(isInline ? src : null);

  useEffect(() => {
    if (!src) {
      setResolvedSrc(null);
      return;
    }
    if (src.startsWith('blob:') || src.startsWith('data:')) {
      setResolvedSrc(src);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    fetchProtectedBlobUrl(src)
      .then(({ blobUrl }) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        objectUrl = blobUrl;
        setResolvedSrc(blobUrl);
      })
      .catch(() => {
        if (!cancelled) {
          // Fall back to direct URL if cookie-based image loading works
          setResolvedSrc(src);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src]);

  if (!resolvedSrc) {
    return <div className={rest.className ?? 'w-full h-full bg-slate-100 animate-pulse'} aria-label={alt} />;
  }

  return <img src={resolvedSrc} alt={alt} {...rest} />;
}
