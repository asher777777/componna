/**
 * Utilities for detecting and embedding video URLs (including YouTube & YouTube Shorts).
 */

const YOUTUBE_URL_REGEX =
  /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts|live)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/i;

/**
 * Extracts an 11-character YouTube video ID from standard, Shorts, Live, Embed, or youtu.be URLs.
 */
export function extractYouTubeId(input?: string, allowBareId = false): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (allowBareId && /^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(YOUTUBE_URL_REGEX);
  return match ? match[1] : null;
}

export interface YouTubeEmbedOptions {
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  controls?: boolean;
  enableJsApi?: boolean;
}

/**
 * Builds a YouTube iframe embed URL from a YouTube URL (including Shorts).
 * Returns null if the input is not a recognized YouTube URL.
 */
export function getYouTubeEmbedUrl(
  input?: string,
  options: YouTubeEmbedOptions = {}
): string | null {
  const videoId = extractYouTubeId(input);
  if (!videoId) return null;

  const {
    autoplay = false,
    muted = true,
    loop = false,
    controls = true,
    enableJsApi = false,
  } = options;

  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
    autoplay: autoplay ? '1' : '0',
    mute: muted ? '1' : '0',
    controls: controls ? '1' : '0',
  });

  if (loop) {
    params.set('loop', '1');
    params.set('playlist', videoId);
  }

  if (enableJsApi) {
    params.set('enablejsapi', '1');
  }

  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}
