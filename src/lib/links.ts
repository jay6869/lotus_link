// Alerts and "open this after signing in" carry the page they lead to. Only a page of this
// app is ever followed: an address on another site, or a script dressed up as a link, is
// treated as no link at all.

/** The link if it is a page of the app ("/booking/…"), otherwise null. */
export function ownLink(link: unknown): string | null {
  if (typeof link !== 'string' || link.length > 500) return null;
  // One slash, then a path. Not "//host" or "/\host" (another site), nothing with a scheme, and no
  // backslash, space, tab or line break anywhere: browsers drop or turn those, and "/<tab>/host" becomes "//host".
  if (!/^\/(?![/\\])[^\\\u0000-\u0020\u007f]*$/.test(link)) return null;
  return link;
}

const STORAGE = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');

/**
 * The address of a profile photo if it is kept in this app's own storage, otherwise null.
 * A picture on any other server is never loaded: its owner would see who opens the app, when,
 * and from which internet address. (With sample data there is no storage: every photo is the device's own.)
 */
export function ownPhoto(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!STORAGE) return url;
  return url.startsWith(`${STORAGE}/storage/v1/object/public/avatars/`) ? url : null;
}
