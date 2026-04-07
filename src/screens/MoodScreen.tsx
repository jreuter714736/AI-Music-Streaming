import React, { useMemo, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  SafeAreaView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSpotifyAuth } from "../auth/SpotifyAuthContext";
import {
  connectSpotifyRemoteWithRetry,
  isSpotifyRemoteConnected,
  playSpotifyUri,
} from "../spotify/spotifyRemote";

const API_PORT = 3001;

function resolveApiBaseUrl() {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (envUrl) return envUrl.replace(/\/$/, "");

  if (Platform.OS === "web") {
    const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
    return `http://${host}:${API_PORT}`;
  }

  const scriptURL: string | undefined = NativeModules?.SourceCode?.scriptURL;
  if (scriptURL) {
    try {
      return `http://${new URL(scriptURL).hostname}:${API_PORT}`;
    } catch {
      // fall through
    }
  }

  const debuggerHost: string | undefined = (globalThis as any)?.Expo?.Constants?.manifest?.debuggerHost;
  if (debuggerHost) {
    const host = debuggerHost.split(":")[0];
    return `http://${host}:${API_PORT}`;
  }

  return `http://localhost:${API_PORT}`;
}

const API_BASE_URL = resolveApiBaseUrl();

type ChatRole = "user" | "assistant";

type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: number;
};

type Track = {
  id: string;
  title: string;
  artist: string;
  uri: string;
  why?: string;
};

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function MoodScreen() {
  const insets = useSafeAreaInsets();
  const { accessToken, login, logout } = useSpotifyAuth();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isPlayingId, setIsPlayingId] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [canLoadMore, setCanLoadMore] = useState(true);
  const [input, setInput] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: makeId(),
      role: "assistant",
      text: "Beschreib mir kurz deine Stimmung oder Situation – dann schlage ich dir Songs vor.",
      createdAt: Date.now(),
    },
  ]);

  const chatMessages = useMemo(() => messages, [messages]);

  async function sendRequest(
    payload: { text?: string; action?: "default" | "more" | "refresh" },
    options?: { visibleUserText?: string; keepInput?: boolean; appendAssistantMessage?: boolean }
  ) {
    const trimmed = payload.text?.trim() ?? "";
    const visibleUserText = options?.visibleUserText ?? trimmed;
    const shouldAppendUserMessage = visibleUserText.length > 0;
    if ((payload.action === "default" && !trimmed) || isSending) return;

    if (shouldAppendUserMessage) {
      const userMsg: ChatMessage = {
        id: makeId(),
        role: "user",
        text: visibleUserText,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
    }

    if (!options?.keepInput) {
      setInput("");
    }
    setIsSending(true);
    const previousTrackCount = tracks.length;

    try {
      const resp = await fetch(`${API_BASE_URL}/recommend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          text: trimmed,
          action: payload.action ?? "default",
          spotifyAccessToken: accessToken,
        }),
      });

      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(txt || `HTTP ${resp.status}`);
      }

      const data = (await resp.json()) as {
        sessionId: string;
        assistantText: string;
        tracks: Track[];
      };

      setSessionId(data.sessionId);
      if ((payload.action ?? "default") === "more") {
        setTracks((prev) => data.tracks);
        setCanLoadMore(data.tracks.length > previousTrackCount);
      } else {
        setTracks(data.tracks);
        setCanLoadMore(true);
      }

      if (options?.appendAssistantMessage !== false) {
        const assistantMsg: ChatMessage = {
          id: makeId(),
          role: "assistant",
          text: data.assistantText,
          createdAt: Date.now() + 1,
        };

        setMessages((prev) => [...prev, assistantMsg]);
      }
    } catch (e: any) {
      const errMsg: ChatMessage = {
        id: makeId(),
        role: "assistant",
        text: `Fehler: ${e?.message ?? "Unbekannt"}`,
        createdAt: Date.now() + 1,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsSending(false);
    }
  }

  async function sendMessage() {
    await sendRequest({ text: input, action: "default" });
  }

  async function loadMoreSongs() {
    if (isSending || isLoadingMore || !canLoadMore || tracks.length === 0) return;
    setIsLoadingMore(true);
    try {
      await sendRequest(
        { action: "more" },
        { visibleUserText: "", appendAssistantMessage: false, keepInput: true }
      );
    } finally {
      setIsLoadingMore(false);
    }
  }

  async function refreshSongs() {
    await sendRequest({ action: "refresh" }, { visibleUserText: "Neue Vorschläge bitte" });
  }

  function pushAssistantMessage(text: string) {
    setMessages((prev) => [
      ...prev,
      {
        id: makeId(),
        role: "assistant",
        text,
        createdAt: Date.now(),
      },
    ]);
  }

  async function handleTrackPress(track: Track) {
    try {
      setIsPlayingId(track.id);

      let token = accessToken;
      if (!token) {
        token = await login();
      }

      if (!token) {
        throw new Error("Spotify ist nicht verbunden.");
      }

      const isConnected = await isSpotifyRemoteConnected();
      if (!isConnected) {
        await connectSpotifyRemoteWithRetry(token, 2);
      }

      await playSpotifyUri(track.uri);
      pushAssistantMessage(`Spiele jetzt: ${track.title} von ${track.artist}`);
    } catch (e: any) {
      pushAssistantMessage(`Playback-Fehler: ${e?.message ?? "Unbekannt"}`);
    } finally {
      setIsPlayingId(null);
    }
  }

  const header = (
    <View>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
        <Text style={{ color: "white", fontSize: 20, fontWeight: "700" }}>Stimmung</Text>
        <Text style={{ color: "#b0b0b0", marginTop: 6 }}>Chat → Songvorschläge (MVP)</Text>
      </View>

      <View style={{ flexDirection: "row", gap: 10, marginTop: 10, paddingHorizontal: 16 }}>
        {accessToken ? (
          <>
            <Text style={{ color: "#7CFC90" }}>Spotify verbunden ✅</Text>
            <TouchableOpacity onPress={logout}>
              <Text style={{ color: "#b0b0b0" }}>Logout</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            onPress={login}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              backgroundColor: "#1DB954",
              borderRadius: 10,
            }}
          >
            <Text style={{ color: "black", fontWeight: "700" }}>Mit Spotify verbinden</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
        <Text style={{ color: "white", fontSize: 16, fontWeight: "700", marginBottom: 8 }}>Chat</Text>
        {chatMessages.map((item) => {
          const isUser = item.role === "user";
          return (
            <View
              key={item.id}
              style={{
                alignSelf: isUser ? "flex-end" : "flex-start",
                maxWidth: "85%",
                marginTop: 10,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 14,
                backgroundColor: isUser ? "#2b2bff" : "#1d1d1d",
              }}
            >
              <Text style={{ color: "white", fontSize: 15, lineHeight: 20 }}>{item.text}</Text>
            </View>
          );
        })}
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
        <Text style={{ color: "white", fontSize: 16, fontWeight: "700" }}>Vorschläge</Text>
        {tracks.length === 0 ? (
          <Text style={{ color: "#b0b0b0", marginTop: 6 }}>
            Noch keine Songs – schreib zuerst eine Nachricht.
          </Text>
        ) : (
          <View style={{ marginTop: 6 }}>
            <Text style={{ color: "#8e8e8e" }}>Tippe auf einen Song, um ihn in Spotify abzuspielen.</Text>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <TouchableOpacity
                onPress={refreshSongs}
                disabled={isSending}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  backgroundColor: isSending ? "#1b1b1b" : "#191919",
                  borderWidth: 1,
                  borderColor: "#2a2a2a",
                }}
              >
                <Text style={{ color: "white", fontWeight: "600" }}>Refresh</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#0b0b0b" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <FlatList
          style={{ flex: 1 }}
          data={tracks}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={header}
          onEndReachedThreshold={0.35}
          onEndReached={() => {
            void loadMoreSongs();
          }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingBottom: 24,
          }}
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => handleTrackPress(item)}
              disabled={isPlayingId === item.id}
              style={{
                marginTop: 10,
                marginHorizontal: 16,
                padding: 12,
                borderRadius: 14,
                backgroundColor: "#141414",
                borderWidth: 1,
                borderColor: "#222",
              }}
            >
              <Text style={{ color: "white", fontWeight: "700" }}>{item.title}</Text>
              <Text style={{ color: "#b0b0b0", marginTop: 4 }}>{item.artist}</Text>
              {item.why ? (
                <Text style={{ color: "#8e8e8e", marginTop: 6, lineHeight: 18 }}>{item.why}</Text>
              ) : null}
              <Text style={{ color: "#7CFC90", marginTop: 8 }}>
                {isPlayingId === item.id ? "Starte Wiedergabe..." : "In Spotify abspielen"}
              </Text>
            </TouchableOpacity>
          )}
          ListFooterComponent={
            isLoadingMore ? (
              <Text style={{ color: "#8e8e8e", textAlign: "center", marginTop: 14 }}>
                Lade weitere Songs...
              </Text>
            ) : null
          }
        />

        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: "#222",
            paddingHorizontal: 12,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12),
            backgroundColor: "#0b0b0b",
          }}
        >
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="z.B. summer vibes, weniger mainstream, eher feminine songs..."
              placeholderTextColor="#777"
              style={{
                flex: 1,
                color: "white",
                borderWidth: 1,
                borderColor: "#2a2a2a",
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 10,
                backgroundColor: "#111",
              }}
              returnKeyType="send"
              onSubmitEditing={sendMessage}
            />
            <TouchableOpacity
              onPress={sendMessage}
              disabled={isSending}
              style={{
                paddingHorizontal: 14,
                justifyContent: "center",
                borderRadius: 14,
                backgroundColor: isSending ? "#4444aa" : "#2b2bff",
              }}
            >
              <Text style={{ color: "white", fontWeight: "700" }}>
                {isSending ? "..." : "Send"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
