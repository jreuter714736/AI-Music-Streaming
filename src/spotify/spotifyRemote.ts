import { Linking, NativeModules } from "react-native";

type SpotifyRemoteNativeModule = {
  connect: (accessToken: string) => Promise<void>;
  disconnect?: () => Promise<void>;
  isConnectedAsync?: () => Promise<boolean>;
  playUri: (uri: string) => Promise<void>;
  getPlayerState?: () => Promise<unknown>;
  pause?: () => Promise<void>;
  resume?: () => Promise<void>;
  skipNext?: () => Promise<void>;
  skipPrevious?: () => Promise<void>;
  skipToNext?: () => Promise<void>;
  skipToPrevious?: () => Promise<void>;
};

export type SpotifyRemotePlayerState = {
  track?: {
    name?: string;
    artist?: { name?: string };
    uri?: string;
  };
  isPaused?: boolean;
  playbackPosition?: number;
};

const nativeRemote: SpotifyRemoteNativeModule | null =
  (NativeModules as any).RNSpotifyRemoteAppRemote ??
  (NativeModules as any).SpotifyAppRemote ??
  (NativeModules as any).SpotifyRemote ??
  null;

function ensureRemote() {
  if (!nativeRemote) {
    throw new Error(
      "Spotify Remote ist nicht verfuegbar. Baue die App als Expo Dev Build mit nativer Spotify-Integration."
    );
  }
  return nativeRemote;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPlayerReady(remote: SpotifyRemoteNativeModule) {
  // On iOS the remote connection can be established a bit before playerAPI is ready.
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      if (remote.getPlayerState) {
        await remote.getPlayerState();
      } else {
        await sleep(250);
      }
      return;
    } catch (err) {
      const msg = String((err as any)?.message ?? err ?? "").toLowerCase();
      const retryable = msg.includes("player is not ready") || msg.includes("playernotready");
      if (!retryable || attempt === 8) throw err;
      await sleep(250);
    }
  }
}

async function ensureTrackStarted(
  remote: SpotifyRemoteNativeModule,
  expectedUri: string
) {
  if (!remote.getPlayerState) return;

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await sleep(350);
    try {
      const state = (await remote.getPlayerState()) as SpotifyRemotePlayerState | null;
      if (state?.track?.uri === expectedUri) {
        return;
      }
    } catch {
      // Give the SDK a moment to settle before deciding playback did not start.
    }
  }

  throw new Error("Spotify hat den gewaehlten Song noch nicht gestartet.");
}

function spotifyUriToTrackUrl(uri: string) {
  const match = uri.match(/^spotify:track:([A-Za-z0-9]+)$/);
  if (!match) return null;
  return `https://open.spotify.com/track/${match[1]}`;
}

export async function openSpotifyAndPlayUri(uri: string) {
  const spotifyAppUri = uri;
  const canOpenSpotifyUri = await Linking.canOpenURL(spotifyAppUri);
  if (canOpenSpotifyUri) {
    await Linking.openURL(spotifyAppUri);
    return;
  }

  const webUrl = spotifyUriToTrackUrl(uri);
  if (webUrl) {
    await Linking.openURL(webUrl);
    return;
  }

  throw new Error("Spotify-Link konnte nicht geoeffnet werden.");
}

export function isSpotifyRemoteAvailable() {
  return Boolean(nativeRemote);
}

export async function connectSpotifyRemote(accessToken: string) {
  const remote = ensureRemote();
  await remote.connect(accessToken);
  await waitForPlayerReady(remote);
}

export async function connectSpotifyRemoteWithRetry(accessToken: string, retries = 3) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await connectSpotifyRemote(accessToken);
      return;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(400);
      }
    }
  }
  const msg = String((lastError as any)?.message ?? lastError ?? "").toLowerCase();
  if (msg.includes("connection refused") || msg.includes("reconnect the transport")) {
    throw new Error(
      "Spotify ist im Hintergrund noch nicht fuer Remote-Wiedergabe bereit. Oeffne Spotify einmal manuell, starte dort kurz einen Song, gehe zurueck in die App und tippe den Track erneut an."
    );
  }
  throw lastError;
}

export async function isSpotifyRemoteConnected() {
  const remote = ensureRemote();
  if (!remote.isConnectedAsync) return false;
  return remote.isConnectedAsync();
}

export async function playSpotifyUri(uri: string) {
  const remote = ensureRemote();
  await waitForPlayerReady(remote);
  await remote.playUri(uri);
  await ensureTrackStarted(remote, uri);
}

export async function pauseSpotifyRemote() {
  const remote = ensureRemote();
  if (!remote.pause) throw new Error("Pause wird vom nativen Modul nicht unterstuetzt.");
  await remote.pause();
}

export async function resumeSpotifyRemote() {
  const remote = ensureRemote();
  if (!remote.resume) throw new Error("Resume wird vom nativen Modul nicht unterstuetzt.");
  await remote.resume();
}

export async function getSpotifyRemotePlayerState(): Promise<SpotifyRemotePlayerState | null> {
  const remote = ensureRemote();
  if (!remote.getPlayerState) return null;
  const state = await remote.getPlayerState();
  return (state as SpotifyRemotePlayerState) ?? null;
}

export async function nextSpotifyRemote() {
  const remote = ensureRemote();
  if (remote.skipToNext) {
    await remote.skipToNext();
    return;
  }
  if (remote.skipNext) {
    await remote.skipNext();
    return;
  }
  throw new Error("Next wird vom nativen Modul nicht unterstuetzt.");
}

export async function previousSpotifyRemote() {
  const remote = ensureRemote();
  if (remote.skipToPrevious) {
    await remote.skipToPrevious();
    return;
  }
  if (remote.skipPrevious) {
    await remote.skipPrevious();
    return;
  }
  throw new Error("Previous wird vom nativen Modul nicht unterstuetzt.");
}
