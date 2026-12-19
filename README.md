# Simple Pomodoro

An ultra-minimalist **Pomodoro** timer built with a **Google Material 3 Expressive** aesthetic, featuring an animated **Fluid Orb**, water-drop ripple effects, **dynamic per-phase colors**, **colorized Android notifications**, a **live Windows system tray countdown**, and **HD haptics**.

---

## Downloads & Web Version

<p>
  <a href="https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Android.apk">
    <img src="https://img.shields.io/badge/Download%20APK-Android-7CE8B5?style=for-the-badge&logo=android&logoColor=000000" alt="Download Android APK" />
  </a>
  <a href="https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Windows.exe">
    <img src="https://img.shields.io/badge/Download%20EXE-Windows%20x64-C8B6FF?style=for-the-badge&logo=windows&logoColor=000000" alt="Download Windows EXE" />
  </a>
  <a href="https://mrmoon1725.github.io/simple-pomodoro/">
    <img src="https://img.shields.io/badge/Open%20App-Web%20Version-FF7058?style=for-the-badge&logo=googlechrome&logoColor=000000" alt="Open Web Version" />
  </a>
</p>

| Platform | Direct Download | Details |
| :--- | :--- | :--- |
| **Android (`.apk`)** | [Simple-Pomodoro-Android.apk](https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Android.apk) | Signed APK ready to install (enable *Install unknown apps* if prompted). |
| **Windows (`.exe` portable)** | [Simple-Pomodoro-Windows.exe](https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Windows.exe) | Portable executable, no installation required (if SmartScreen warns, click *More info → Run anyway*). |
| **Web (no install)** | [mrmoon1725.github.io/simple-pomodoro](https://mrmoon1725.github.io/simple-pomodoro/) | Includes a **Download** button in the top bar to grab both native builds. |

---

## Key Features

- **Material 3 Expressive Fluid Orb:** 12-wave lobed ring that smoothly rotates and breathes while the timer runs, with concentric water-ripple rings and an elastic spring pulse on start or pause.
- **Dynamic per-phase color system** (applied across the UI, status bar, navigation bar, Android Recents, Windows title bar, and **colorized notifications**):
  | Phase | Surface | Accent |
  | :--- | :--- | :--- |
  | **Focus (1/4 – 4/4)** | `#06140E` | `#7CE8B5` (Mint green) |
  | **Short Break** | `#1E0B08` | `#FF7058` (Warm coral) |
  | **Long Break** | `#100C1F` | `#C8B6FF` (Lavender) |
- **Native timer notifications:**
  - **Android:** persistent **phase-colorized** notification (`setColorized(true)`) with a live chronometer, progress bar, and quick action buttons (**Pause/Resume**, **Next**, **Reset**) across active, paused, and phase-completed states.
  - **Windows:** native Toast notifications, **live system tray** countdown, and **taskbar progress bar**.
- **HD "Water Drop" Haptics (Android):** uses `BasicEnvelopeBuilder` (Android 16 / API 36) and LRA `VibrationEffect.Composition` primitives (Android 11+) to simulate an expanding water ripple on start and a reverse pulse on pause.
- **Web Audio API harmonic sound**, keyboard shortcuts (`Space`, `N`, `R`, `,`), presets (`25/5/15`, `50/10/20`, `15/3/10`), and `localStorage` persistence.

---

## Tech Stack

- **Core & Web:** TypeScript, Vite, CSS, Web Audio API
- **Windows Desktop:** Electron, `electron-builder` (portable x64 `.exe`)
- **Android:** Capacitor, Java (custom native notification & haptics bridge)
- **CI/CD:** GitHub Actions (automated Android APK & Windows EXE release builds)

---

## Quick Deploy on Netlify

The repository includes [`netlify.toml`](netlify.toml) pre-configured for the web build:
1. Go to **Netlify** → **Add new site** → **Import an existing project**.
2. Select **`MrMoon1725/simple-pomodoro`**.
3. Netlify will automatically detect `npm run build` and the `dist/` output directory.

---

## Development & Build

```bash
npm install
npm run dev            # Local Vite dev server
npm run build          # TypeScript check + Web build in dist/
npm run build:windows  # Portable Windows EXE in release/Simple-Pomodoro-Windows.exe
npm run android:apk    # Signed debug APK in android/app/build/outputs/apk/debug/app-debug.apk
```
