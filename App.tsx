import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { View, Text } from "react-native";
import MoodScreen from "./src/screens/MoodScreen";
import { SpotifyAuthProvider } from "./src/auth/SpotifyAuthContext";


const Tab = createBottomTabNavigator();

function SearchScreen() {
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
      <Text>Suche</Text>
    </View>
  );
}

function LibraryScreen() {
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
      <Text>Mediathek</Text>
    </View>
  );
}


export default function App() {
  return (
    <SpotifyAuthProvider>
      <NavigationContainer>
        <Tab.Navigator>
          <Tab.Screen name="Suche" component={SearchScreen} options={{ tabBarIcon: () => null }} />
          <Tab.Screen name="Mediathek" component={LibraryScreen} options={{ tabBarIcon: () => null }} />
          <Tab.Screen name="Stimmung" component={MoodScreen} options={{ tabBarIcon: () => null }} />
        </Tab.Navigator>
      </NavigationContainer>
    </SpotifyAuthProvider>
  );
}
