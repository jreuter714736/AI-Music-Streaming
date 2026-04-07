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

function isConnectionRefusedError(err: unknown) {
  const msg = String((err as any)?.message ?? err ?? "").toLowerCase();
  return msg.includes("connection refused") || msg.includes("reconnect the transport");
}

async function wakeSpotifyApp() {
  try {
    const spotifyUrl = "spotify://";
    const canOpen = await Linking.canOpenURL(spotifyUrl);
    if (canOpen) {
      await Linking.openURL(spotifyUrl);
      await sleep(1800);
    }
  } catch {
    // best effort only
  }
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
  const remote = ensureRemote();
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await connectSpotifyRemote(accessToken);
      return;
    } catch (err) {
      lastError = err;
      if (isConnectionRefusedError(err) && remote.disconnect) {
        try {
          await remote.disconnect();
        } catch {
          // ignore disconnect failures between retries
        }
        await wakeSpotifyApp();
      }
      if (attempt < retries) {
        await sleep(1200);
      }
    }
  }
  if (isConnectionRefusedError(lastError)) {
    throw new Error(
      "Spotify Remote Verbindung abgelehnt. Bitte Spotify oeffnen, einen Song kurz starten und dann wieder in die App wechseln."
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
  let lastError: unknown;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      await waitForPlayerReady(remote);
      await remote.playUri(uri);
      return;
    } catch (err) {
      lastError = err;
      const msg = String((err as any)?.message ?? err ?? "").toLowerCase();
      const isPlayerNotReady = msg.includes("player is not ready");
      if (!isPlayerNotReady || attempt === 8) break;
      await sleep(300);
    }
  }
  throw lastError;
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
