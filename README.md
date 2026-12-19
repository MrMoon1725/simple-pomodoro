# Simple Pomodoro

Temporizador **Pomodoro** ultra-minimalista con estética **Google Material 3 Expressive**, **Orbe Fluido** animado, efectos de gota de agua, **colores dinámicos por fase**, **notificaciones a color en Android**, **bandeja en vivo en Windows** y **háptica HD**.

---

## Descargas y versión Web

<p>
  <a href="https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Android.apk">
    <img src="https://img.shields.io/badge/Descargar%20APK-Android-7CE8B5?style=for-the-badge&logo=android&logoColor=000000" alt="Descargar APK para Android" />
  </a>
  <a href="https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Windows.exe">
    <img src="https://img.shields.io/badge/Descargar%20EXE-Windows%20x64-C8B6FF?style=for-the-badge&logo=windows&logoColor=000000" alt="Descargar EXE para Windows" />
  </a>
  <a href="https://mrmoon1725.github.io/simple-pomodoro/">
    <img src="https://img.shields.io/badge/Abrir%20App-Versi%C3%B3n%20Web-FF7058?style=for-the-badge&logo=googlechrome&logoColor=000000" alt="Abrir versión Web" />
  </a>
</p>

| Plataforma | Descarga directa | Detalles |
| :--- | :--- | :--- |
| **Android (`.apk`)** | [Simple-Pomodoro-Android.apk](https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Android.apk) | APK firmado listo para instalar (habilita *Instalar apps desconocidas* si tu móvil lo pide). |
| **Windows (`.exe` portable)** | [Simple-Pomodoro-Windows.exe](https://github.com/MrMoon1725/simple-pomodoro/releases/latest/download/Simple-Pomodoro-Windows.exe) | Portable sin instalación (si SmartScreen avisa, pulsa *Más información → Ejecutar de todas formas*). |
| **Web (sin instalar)** | [mrmoon1725.github.io/simple-pomodoro](https://mrmoon1725.github.io/simple-pomodoro/) | Incluye botón **Descargar** en la barra superior para bajar ambos ejecutables. |

---

## Características principales

- **Orbe Fluido Material 3 Expressive:** aro lobulado de 12 ondas que gira y respira suavemente mientras el temporizador corre, con anillos concéntricos tipo agua y pulso elástico (*spring*) al iniciar o pausar.
- **Colores distintivos por fase** (en la interfaz, barra de estado, barra de navegación, Apps Recientes en Android, barra de título en Windows y **notificaciones a color**):
  | Fase | Superficie | Acento |
  | :--- | :--- | :--- |
  | **Enfoque (1/4 – 4/4)** | `#06140E` | `#7CE8B5` (Verde menta) |
  | **Descanso Corto** | `#1E0B08` | `#FF7058` (Coral cálido) |
  | **Descanso Largo** | `#100C1F` | `#C8B6FF` (Lavanda) |
- **Notificaciones del temporizador:**
  - **Android:** notificación persistente **colorizada por fase** (`setColorized(true)`) con cronómetro en vivo, barra de progreso y botones rápidos (**Pausar/Reanudar**, **Siguiente**, **Reiniciar**), tanto activa como en pausa y al finalizar cada fase.
  - **Windows:** notificaciones Toast nativas, **bandeja del sistema** con cuenta regresiva en vivo y **barra de progreso** en la barra de tareas.
- **Háptica HD "Gota de agua" (Android):** aprovecha `BasicEnvelopeBuilder` (Android 16 / API 36) y primitivas LRA `VibrationEffect.Composition` (Android 11+) para simular una gota abriendo onda al iniciar y devolviéndose al pausar.
- **Audio armónico Web Audio API**, atajos de teclado (`Espacio`, `N`, `R`, `,`), preajustes (`25/5/15`, `50/10/20`, `15/3/10`) y persistencia en `localStorage`.

---

## Despliegue rápido en Netlify

El repositorio ya incluye [`netlify.toml`](netlify.toml) listo para publicar la versión web:
1. Ve a **Netlify** → **Add new site** → **Import an existing project**.
2. Selecciona **`MrMoon1725/simple-pomodoro`**.
3. Netlify detectará automáticamente `npm run build` y la carpeta `dist/`.

---

## Desarrollo y compilación

```bash
npm install
npm run dev            # Servidor local Vite
npm run build          # Build web en dist/
npm run build:windows  # Ejecutable portable en release/Simple-Pomodoro-Windows.exe
npm run android:apk    # APK debug firmado en android/app/build/outputs/apk/debug/app-debug.apk
```
