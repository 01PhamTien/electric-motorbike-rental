import { useEffect, useState } from 'react';
import { ScooterArt } from './ScooterArt';
import { api } from '../services/api';

type PhotoProps = { url?: string | null; alt: string; className?: string };

const uploadedPath = /^\/api\/vehicle-models\/images\/[0-9a-f-]+\.(?:png|jpg|webp)$/i;
const legacyPath = /^\/images\/vehicle-models\/[\w./-]+\.(?:webp|png|jpe?g)$/i;

function isNgrok(url: string): boolean {
  try { return /(?:^|\.)ngrok(?:-free)?\.(?:app|dev|io)$/i.test(new URL(url).hostname); }
  catch { return false; }
}

function PhotoFallback({ alt, className = '' }: PhotoProps) {
  return <div className={'flex h-full w-full items-center justify-center ' + className} role="img" aria-label={'Hình minh họa cho ' + alt}>
    <ScooterArt />
  </div>;
}

/** Uploaded photos are public API resources. Legacy photos can be on either host. */
export function ModelPhoto({ url, alt, className = '' }: PhotoProps) {
  const value = url?.trim() || '';
  const origin = (api.defaults.baseURL || 'http://localhost:3000/api').replace(/\/api\/?$/, '');
  let backendUrl = '';
  let staticUrl = '';
  if (uploadedPath.test(value)) backendUrl = origin + value;
  else if (legacyPath.test(value) && !value.split('/').some(part => part === '..' || part === '.')) {
    staticUrl = value;
    backendUrl = origin + value;
  } else if (/^https:\/\/[^\s]+$/i.test(value)) {
    // Only use the tunnel header on our own known photo endpoints.
    if (value.startsWith(origin + '/') && uploadedPath.test(value.slice(origin.length))) backendUrl = value;
    else staticUrl = value;
  }
  if (!backendUrl && !staticUrl) return <PhotoFallback alt={alt} className={className}/>;
  return <PhotoSource key={staticUrl + '|' + backendUrl} staticUrl={staticUrl} backendUrl={backendUrl} alt={alt} className={className}/>;
}

function PhotoSource({ staticUrl, backendUrl, alt, className = '' }: PhotoProps & { staticUrl: string; backendUrl: string }) {
  const [useBackend, setUseBackend] = useState(!staticUrl);
  const [failed, setFailed] = useState(false);
  const [blobUrl, setBlobUrl] = useState('');
  const needsHeader = useBackend && Boolean(backendUrl) && isNgrok(backendUrl);

  useEffect(() => {
    if (!needsHeader) return;
    const controller = new AbortController();
    let objectUrl = '';
    let disposed = false;
    const timer = window.setTimeout(() => controller.abort(), 15000);
    // An img src cannot attach ngrok's documented browser-warning bypass header.
    // Do not send the JWT or cookies: these photo endpoints are public.
    void (async () => {
      try {
        const response = await fetch(backendUrl, {
          headers: { 'ngrok-skip-browser-warning': 'true', Accept: 'image/*' },
          credentials: 'omit',
          signal: controller.signal,
        });
        if (!response.ok || !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(response.headers.get('Content-Type') || '')) {
          throw new Error('Expected an image response');
        }
        const blob = await response.blob();
        if (disposed) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      } catch {
        if (!disposed) setFailed(true);
      } finally { window.clearTimeout(timer); }
    })();
    return () => {
      disposed = true;
      controller.abort();
      window.clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [backendUrl, needsHeader]);

  const src = useBackend ? (needsHeader ? blobUrl : backendUrl) : staticUrl;
  if (failed || !src) return <PhotoFallback alt={alt} className={className}/>;
  return <img
    src={src}
    alt={alt}
    loading="lazy"
    decoding="async"
    className={'h-full w-full object-contain p-5 ' + className}
    onError={() => {
      if (!useBackend && backendUrl) setUseBackend(true);
      else setFailed(true);
    }}
  />;
}
