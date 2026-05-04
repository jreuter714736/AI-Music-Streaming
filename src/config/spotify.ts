export const SPOTIFY_CLIENT_ID = "43659c6380dc461e8aa2ed0489027087";

export const SPOTIFY_AUTH_SCOPES = [
  "app-remote-control",
  "streaming",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-top-read",
  "user-read-recently-played",
  "user-library-read",
  "playlist-modify-private",
];

export const SPOTIFY_IOS_SCOPE_BITMASK =
  (1 << 3) |
  (1 << 14) |
  (1 << 13) |
  (1 << 10) |
  (1 << 15) |
  (1 << 16) |
  (1 << 17) |
  (1 << 11) |
  (1 << 18) |
  (1 << 6);

export function getSpotifyRedirectUri() {
  const envRedirect = process.env.EXPO_PUBLIC_SPOTIFY_REDIRECT_URI?.trim();
  if (envRedirect) return envRedirect;
  return "moodwave://spotify-auth";
}
