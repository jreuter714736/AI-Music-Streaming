import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Linking,
  NativeModules,
  Platform,
  SafeAreaView,
  ScrollView,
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

const QUICK_SUGGESTIONS = [
  "Chill am Strand",
  "Feelgood Vibes",
  "Konzentration",
  "Workout",
  "Roadtrip",
  "Abend entspannen",
];

const ITERATION_CHIPS = [
  "Mehr chill",
  "Weniger mainstream",
  "Mehr unbekannt",
];

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function extractErrorMessage(raw: string, fallbackStatus: number) {
  if (!raw) return `HTTP ${fallbackStatus}`;

  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed.error === "string" && parsed.error.length > 0) {
      return parsed.error;
    }
  } catch {
    // keep raw text
  }

  return raw;
}

export default function MoodScreen() {
  const insets = useSafeAreaInsets();
  const { accessToken, logout } = useSpotifyAuth();
  const chatScrollRef = useRef<ScrollView | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animatedMessageIdRef = useRef<string | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isPlayingId, setIsPlayingId] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);
  const [canLoadMore, setCanLoadMore] = useState(true);
  const [input, setInput] = useState<string>("");
  const [animatedMessageId, setAnimatedMessageId] = useState<string | null>(null);
  const [animatedMessageText, setAnimatedMessageText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: makeId(),
      role: "assistant",
      text: "Was möchtest du hören?",
      createdAt: Date.now(),
    },
  ]);

  const chatMessages = useMemo(() => messages, [messages]);
  const isEmptyState = tracks.length === 0 && chatMessages.length === 1;
  const visibleChatMessages = useMemo(
    () =>
      chatMessages.map((message) =>
        message.id === animatedMessageId ? { ...message, text: animatedMessageText } : message
      ),
    [animatedMessageId, animatedMessageText, chatMessages]
  );

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const latestMessage = chatMessages[chatMessages.length - 1];
    if (!latestMessage || latestMessage.role !== "assistant" || chatMessages.length === 1) {
      return;
    }

    if (animatedMessageIdRef.current === latestMessage.id) {
      return;
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    animatedMessageIdRef.current = latestMessage.id;
    setAnimatedMessageId(latestMessage.id);
    setAnimatedMessageText("");

    const fullText = latestMessage.text;
    let index = 0;

    const typeNext = () => {
      index = Math.min(index + 2, fullText.length);
      setAnimatedMessageText(fullText.slice(0, index));

      if (index < fullText.length) {
        typingTimeoutRef.current = setTimeout(typeNext, 14);
      }
    };

    typingTimeoutRef.current = setTimeout(typeNext, 14);

    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [chatMessages]);

  async function ensureSpotifyReady() {
    const token = accessToken;
    if (!token) {
      throw new Error("Spotify ist nicht verbunden.");
    }

    const isConnected = await isSpotifyRemoteConnected();
    if (!isConnected) {
      await connectSpotifyRemoteWithRetry(token, 2);
    }

    return token;
  }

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
        throw new Error(extractErrorMessage(txt, resp.status));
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

  async function sendPreset(text: string) {
    await sendRequest({ text, action: "default" });
  }

  async function saveCurrentTracksAsPlaylist() {
    if (!sessionId || !accessToken || tracks.length === 0 || isSavingPlaylist) return;

    setIsSavingPlaylist(true);
    try {
      const resp = await fetch(`${API_BASE_URL}/playlist/from-current`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          spotifyAccessToken: accessToken,
        }),
      });

      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(extractErrorMessage(txt, resp.status));
      }

      const data = (await resp.json()) as {
        playlistUrl?: string;
        addedCount: number;
      };

      if (data.playlistUrl) {
        await Linking.openURL(data.playlistUrl);
      }
    } catch {
      // no-op: keep technical playlist errors out of the chat UI
    } finally {
      setIsSavingPlaylist(false);
    }
  }

  async function handleTrackPress(track: Track) {
    try {
      setIsPlayingId(track.id);
      await ensureSpotifyReady();
      await playSpotifyUri(track.uri);
    } catch {
      // no-op: playback status/errors should not show up in the chat
    } finally {
      setIsPlayingId(null);
    }
  }

  const header = (
    <View>
      {isEmptyState ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
          <View
            style={{
              borderRadius: 26,
              backgroundColor: "#101018",
              borderWidth: 1,
              borderColor: "#1f1f2b",
              padding: 22,
            }}
          >
            <View
              style={{
                alignSelf: "center",
                width: 76,
                height: 76,
                borderRadius: 24,
                backgroundColor: "#5e39db",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Text style={{ color: "white", fontSize: 28 }}>☻</Text>
            </View>
            <Text
              style={{
                color: "white",
                fontSize: 28,
                fontWeight: "800",
                textAlign: "center",
                marginTop: 18,
              }}
            >
              Was möchtest du hören?
            </Text>
            <Text
              style={{
                color: "#a7a7b5",
                fontSize: 16,
                lineHeight: 24,
                textAlign: "center",
                marginTop: 10,
              }}
            >
              Beschreibe eine Stimmung, eine Situation oder tippe auf einen schnellen Einstieg.
            </Text>

            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 12,
                justifyContent: "center",
                marginTop: 22,
              }}
            >
              {QUICK_SUGGESTIONS.map((suggestion) => (
                <TouchableOpacity
                  key={suggestion}
                  onPress={() => {
                    void sendPreset(suggestion);
                  }}
                  style={{
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    borderRadius: 999,
                    backgroundColor: "#171723",
                    borderWidth: 1,
                    borderColor: "#242437",
                  }}
                >
                  <Text style={{ color: "white", fontWeight: "600" }}>{suggestion}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      ) : (
        <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <Text style={{ color: "white", fontSize: 16, fontWeight: "700", marginBottom: 8 }}>Chat</Text>
          <View
            style={{
              height: 260,
              borderRadius: 18,
              backgroundColor: "#111",
              borderWidth: 1,
              borderColor: "#1f1f1f",
              overflow: "hidden",
            }}
          >
            <ScrollView
              ref={chatScrollRef}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10 }}
              onContentSizeChange={() => {
                chatScrollRef.current?.scrollToEnd({ animated: true });
              }}
            >
              {visibleChatMessages.map((item) => {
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
              {isSending ? (
                <View
                  style={{
                    alignSelf: "flex-start",
                    maxWidth: "70%",
                    marginTop: 10,
                    paddingVertical: 12,
                    paddingHorizontal: 14,
                    borderRadius: 14,
                    backgroundColor: "#1d1d1d",
                  }}
                >
                  <Text style={{ color: "#cfcfe0", fontSize: 15 }}>Ich suche passende Songs ...</Text>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      )}

      <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
        {tracks.length > 0 ? (
          <View>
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
              <TouchableOpacity
                onPress={saveCurrentTracksAsPlaylist}
                disabled={isSending || isSavingPlaylist || !accessToken || !sessionId}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  backgroundColor: isSavingPlaylist ? "#17301f" : "#1DB954",
                }}
              >
                <Text style={{ color: "black", fontWeight: "700" }}>
                  {isSavingPlaylist ? "Speichere..." : "Als Playlist speichern"}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
              {ITERATION_CHIPS.map((chip) => (
                <TouchableOpacity
                  key={chip}
                  onPress={() => {
                    void sendPreset(chip);
                  }}
                  style={{
                    paddingVertical: 8,
                    paddingHorizontal: 14,
                    borderRadius: 999,
                    backgroundColor: "#151520",
                    borderWidth: 1,
                    borderColor: "#232334",
                  }}
                >
                  <Text style={{ color: "white", fontWeight: "600" }}>{chip}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        {isSending && tracks.length === 0 ? (
          <View style={{ marginTop: 14, gap: 10 }}>
            {[0, 1, 2].map((index) => (
              <View
                key={index}
                style={{
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: "#141414",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              >
                <View
                  style={{
                    width: index === 0 ? "48%" : index === 1 ? "56%" : "42%",
                    height: 18,
                    borderRadius: 8,
                    backgroundColor: "#262632",
                  }}
                />
                <View
                  style={{
                    width: index === 0 ? "34%" : index === 1 ? "28%" : "31%",
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: "#20202a",
                    marginTop: 10,
                  }}
                />
                <View
                  style={{
                    width: "92%",
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: "#1b1b23",
                    marginTop: 12,
                  }}
                />
                <View
                  style={{
                    width: "70%",
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: "#1b1b23",
                    marginTop: 8,
                  }}
                />
              </View>
            ))}
          </View>
        ) : null}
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
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 8,
            backgroundColor: "#0b0b0b",
            borderBottomWidth: 1,
            borderBottomColor: "#161616",
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: "#7d5cff", fontSize: 34, fontWeight: "800", letterSpacing: -1 }}>
              Stimmung
            </Text>
            <TouchableOpacity
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#d7d7e5", fontSize: 24 }}>⚙︎</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 10 }}>
            <TouchableOpacity onPress={logout}>
              <Text style={{ color: "#b0b0b0", fontSize: 16 }}>Logout</Text>
            </TouchableOpacity>
          </View>
        </View>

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
