import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Text, TouchableOpacity, View } from "react-native";
import MoodScreen from "./src/screens/MoodScreen";
import { SpotifyAuthProvider, useSpotifyAuth } from "./src/auth/SpotifyAuthContext";

const Tab = createBottomTabNavigator();

function PlaceholderScreen({ label }: { label: string }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0b0b0b",
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: 24,
      }}
    >
      <Text style={{ color: "white", fontSize: 28, fontWeight: "800" }}>{label}</Text>
      <Text
        style={{
          color: "#9a9aac",
          fontSize: 16,
          textAlign: "center",
          marginTop: 12,
          lineHeight: 24,
        }}
      >
        Dieser Bereich kommt später. Aktuell ist der Tab `Stimmung` der ausgebaute Hauptflow.
      </Text>
    </View>
  );
}

function OnboardingScreen() {
  const { login } = useSpotifyAuth();

  return (
    <View style={{ flex: 1, backgroundColor: "#07070d", paddingHorizontal: 24, justifyContent: "center" }}>
      <View
        style={{
          alignSelf: "center",
          width: 104,
          height: 104,
          borderRadius: 52,
          backgroundColor: "#5e39db",
          justifyContent: "center",
          alignItems: "center",
          shadowColor: "#6d47ff",
          shadowOpacity: 0.4,
          shadowRadius: 22,
        }}
      >
        <Text style={{ color: "white", fontSize: 38, fontWeight: "800" }}>♪</Text>
      </View>

      <Text
        style={{
          color: "white",
          fontSize: 42,
          fontWeight: "800",
          textAlign: "center",
          marginTop: 28,
          letterSpacing: -1,
        }}
      >
        Stimmung
      </Text>
      <Text
        style={{
          color: "#b4b4c5",
          fontSize: 18,
          lineHeight: 30,
          textAlign: "center",
          marginTop: 18,
        }}
      >
        Musik, die zu dir passt. Einfach beschreiben, wir finden den Sound dazu.
      </Text>

      <View
        style={{
          marginTop: 30,
          borderRadius: 24,
          backgroundColor: "#101018",
          borderWidth: 1,
          borderColor: "#1f1f2b",
          padding: 20,
          gap: 18,
        }}
      >
        <View>
          <Text style={{ color: "white", fontSize: 18, fontWeight: "700" }}>Natürlich chatten</Text>
          <Text style={{ color: "#9f9fb0", marginTop: 4, lineHeight: 22 }}>
            Beschreibe, wonach dir ist.
          </Text>
        </View>
        <View>
          <Text style={{ color: "white", fontSize: 18, fontWeight: "700" }}>Neue Musik entdecken</Text>
          <Text style={{ color: "#9f9fb0", marginTop: 4, lineHeight: 22 }}>
            Weniger Mainstream, mehr du.
          </Text>
        </View>
        <View>
          <Text style={{ color: "white", fontSize: 18, fontWeight: "700" }}>Immer besser werden</Text>
          <Text style={{ color: "#9f9fb0", marginTop: 4, lineHeight: 22 }}>
            Wir lernen deinen Geschmack.
          </Text>
        </View>
      </View>

      <TouchableOpacity
        onPress={() => {
          void login();
        }}
        style={{
          marginTop: 30,
          backgroundColor: "#1DB954",
          borderRadius: 20,
          paddingVertical: 18,
          alignItems: "center",
        }}
      >
        <Text style={{ color: "black", fontSize: 22, fontWeight: "800" }}>Mit Spotify verbinden</Text>
      </TouchableOpacity>

      <Text style={{ color: "#84849a", textAlign: "center", marginTop: 16, lineHeight: 24 }}>
        Du wirst zu Spotify weitergeleitet und meldest dich dort an.
      </Text>
    </View>
  );
}

function AppContent() {
  const { accessToken } = useSpotifyAuth();

  if (!accessToken) {
    return <OnboardingScreen />;
  }

  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: "#09090f",
            borderTopColor: "#1a1a24",
            height: 84,
            paddingTop: 8,
            paddingBottom: 10,
          },
          tabBarActiveTintColor: "#7d5cff",
          tabBarInactiveTintColor: "#8f8fa3",
          tabBarLabelStyle: {
            fontSize: 13,
            fontWeight: "600",
          },
        }}
      >
        <Tab.Screen
          name="Suche"
          children={() => <PlaceholderScreen label="Suche" />}
          options={{ tabBarIcon: () => <Text style={{ color: "#8f8fa3", fontSize: 20 }}>⌕</Text> }}
        />
        <Tab.Screen
          name="Mediathek"
          children={() => <PlaceholderScreen label="Mediathek" />}
          options={{ tabBarIcon: () => <Text style={{ color: "#8f8fa3", fontSize: 20 }}>♫</Text> }}
        />
        <Tab.Screen
          name="Stimmung"
          component={MoodScreen}
          options={{ tabBarIcon: () => <Text style={{ color: "#7d5cff", fontSize: 20 }}>◉</Text> }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SpotifyAuthProvider>
      <SafeAreaProvider>
        <AppContent />
      </SafeAreaProvider>
    </SpotifyAuthProvider>
  );
}
