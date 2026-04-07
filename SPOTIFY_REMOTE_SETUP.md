# Spotify Remote Setup (Dev Build)

This project now expects native Spotify App Remote integration for full-track playback while staying inside your app UI.

## 1) Install native Spotify remote package

Pick one maintained React Native Spotify App Remote package and install it.

Example (replace with the package you choose):

```bash
npm install <spotify-app-remote-package>
```

Then run install for native dependencies:

```bash
npx expo prebuild
```

## 2) Implement native module name

`src/spotify/spotifyRemote.ts` expects a native module named either:

- `SpotifyAppRemote`
- `SpotifyRemote`

If your package exports a different module/method names, adapt that file.

Required methods in the adapter:

- `connect(accessToken)`
- `playUri(uri)`
- `pause()`
- `skipNext()`
- `skipPrevious()`

## 3) Build and run a Dev Build (not Expo Go)

iOS:

```bash
npm run ios:run
npm run start:dev-client
```

Android:

```bash
npm run android:run
npm run start:dev-client
```

## 4) Spotify dashboard

Keep redirect URI and app settings consistent with your app scheme/client id.

Current app config uses:

- scheme: `moodwave`
- bundle/package: `com.jore.musicmatch`

## 5) Expected behavior

- User logs in with Spotify.
- Tap a track in Mood screen.
- Full song playback starts via Spotify app remote backend service.
- Your app UI stays in foreground.
