import React, { createContext, useContext, useMemo, useState } from "react";
import { NativeModules, Platform } from "react-native";
import {
  getSpotifyRedirectUri,
  SPOTIFY_AUTH_SCOPES,
  SPOTIFY_CLIENT_ID,
  SPOTIFY_IOS_SCOPE_BITMASK,
} from "../config/spotify";

type SpotifyAuthContextValue = {
  accessToken: string | null;
  login: () => Promise<string | null>;
  logout: () => void;
};

const SpotifyAuthContext = createContext<SpotifyAuthContextValue | null>(null);

export function useSpotifyAuth() {
  const ctx = useContext(SpotifyAuthContext);
  if (!ctx) throw new Error("useSpotifyAuth must be used within SpotifyAuthProvider");
  return ctx;
}

type NativeSpotifyAuthModule = {
  authorize: (config: {
    clientID: string;
    redirectURL: string;
    scopes: string[] | number;
    showDialog?: boolean;
  }) => Promise<{ accessToken: string }>;
  getSession?: () => Promise<{ accessToken?: string } | null>;
  endSession?: () => Promise<void>;
};

const nativeSpotifyAuth: NativeSpotifyAuthModule | null =
  (NativeModules as any).RNSpotifyRemoteAuth ?? null;

export function SpotifyAuthProvider({ children }: { children: React.ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(null);

  async function login(): Promise<string | null> {
    try {
      const redirectUri = getSpotifyRedirectUri();
      console.log("SPOTIFY REDIRECT URI:", redirectUri);
      console.log("SPOTIFY NATIVE AUTH AVAILABLE:", Boolean(nativeSpotifyAuth?.authorize));

      if (nativeSpotifyAuth?.authorize) {
        const scopesForPlatform: string[] | number =
          Platform.OS === "ios" ? SPOTIFY_IOS_SCOPE_BITMASK : SPOTIFY_AUTH_SCOPES;

        await nativeSpotifyAuth.authorize({
          clientID: SPOTIFY_CLIENT_ID,
          redirectURL: redirectUri,
          scopes: scopesForPlatform,
          showDialog: false,
        });

        const session = await nativeSpotifyAuth.getSession?.();
        const token = session?.accessToken;
        if (!token) {
          throw new Error("Spotify native auth returned no access token");
        }

        setAccessToken(token);
        return token;
      }

      if (Platform.OS === "web") {
        throw new Error("Spotify Remote Vollwiedergabe ist auf Web nicht verfuegbar.");
      }

      throw new Error(
        "Native Spotify Auth nicht verfuegbar. Du nutzt nicht den richtigen Dev Build."
      );
    } catch (err) {
      console.error("SPOTIFY LOGIN ERROR:", err);
      return null;
    }
  }

  function logout() {
    nativeSpotifyAuth?.endSession?.().catch(() => {
      // no-op
    });
    setAccessToken(null);
  }

  const value = useMemo(() => ({ accessToken, login, logout }), [accessToken]);

  return <SpotifyAuthContext.Provider value={value}>{children}</SpotifyAuthContext.Provider>;
}
