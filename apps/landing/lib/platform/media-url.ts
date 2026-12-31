// The addresses stored images are served from. No database, so client components can import it.
export const mediaUrl = (id: string): string => `/api/journal-media/${id}`;

// A journal photo on the Hack Club CDN keeps that address as its row's path: https://cdn.hackclub.com/<id>/<file>.
const CDN_FILE = /^https:\/\/cdn\.hackclub\.com\/([A-Za-z0-9-]{8,64})\/[^/?#\s()]+$/;
export const cdnFileId = (url: string): string | null => CDN_FILE.exec(url)?.[1] ?? null;

// The address an entry's text uses for a photo: the CDN address when it has one, our own route otherwise.
export const photoSrc = (photo: { id: string; src?: string }): string => photo.src ?? mediaUrl(photo.id);

const OWN_MEDIA = /^\/api\/journal-media\/[A-Za-z0-9_-]+$/;
export const isOwnMediaPath = (url: string): boolean => OWN_MEDIA.test(url);
export const isHostedPhoto = (url: string): boolean => isOwnMediaPath(url) || cdnFileId(url) !== null;
