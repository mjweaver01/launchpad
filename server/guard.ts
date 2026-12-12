import type { HandlerEvent } from '@netlify/functions';

const isLocalHost = (host: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);

/**
 * True when a browser on another website is calling this function.
 * These functions spend API keys and are only meant for this app's own pages.
 * This stops other sites from using them through their visitors' browsers;
 * it does not stop a script that fakes its headers.
 */
export const isCrossSiteRequest = (event: HandlerEvent): boolean => {
  const headers = event.headers || {};

  // Modern browsers say where a request comes from
  const fetchSite = headers['sec-fetch-site'];
  if (fetchSite) return fetchSite === 'cross-site';

  // Older browsers: compare the Origin header, when sent, with our own host
  const origin = headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    return !(
      originHost === headers.host ||
      originHost === headers['x-forwarded-host'] ||
      isLocalHost(originHost)
    );
  } catch {
    return true;
  }
};
