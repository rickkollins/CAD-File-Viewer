# CAD File Viewer

A fast desktop viewer for **STL**, **3MF** and **OBJ** files that you can open straight from your file manager's right-click menu. It runs on Windows, macOS and Linux and is built with Electron and Three.js.

![CAD File Viewer showing a 3MF model](docs/screenshot.png)

## Features

- Opens STL (binary and ASCII), 3MF (including the file's colours) and OBJ
- Right-click integration on Windows, macOS and Linux (see below)
- Orbit, pan and zoom; double-click a point to orbit around it
- Iso, front, back, left, right, top and bottom views, plus fit-to-view
- Perspective or orthographic camera
- Wireframe, feature edges and grid toggles, with a custom model colour
- Z-up / Y-up toggle (STL and 3MF default to Z-up, OBJ to Y-up)
- Model info: triangle and vertex counts, X/Y/Z size, surface area, volume (flagged if the mesh isn't closed)
- Drag and drop, multiple windows, PNG screenshots

## Install

Download the installer for your system from the [Releases](../../releases) page. Each push to `main` also stores the builds as artifacts on the [Actions](../../actions) tab.

| OS | File | Right-click integration |
|---|---|---|
| Windows | `CAD-File-Viewer-x.y.z-win-*.exe` | Adds **Open with CAD File Viewer** to the menu for `.stl`, `.3mf` and `.obj` files and lists the app under **Open with**. Your default app for these types is left unchanged. On Windows 11 the entry is under **Show more options** (or Shift+right-click). |
| macOS | `CAD-File-Viewer-x.y.z-mac-*.dmg` | Right-click a model, then **Open With → CAD File Viewer**. The app is unsigned, so the first time you open it, right-click the app and choose **Open**. |
| Linux | `.deb` (recommended) or `.AppImage` | The `.deb` registers the app for STL/3MF/OBJ MIME types, so it appears under **Open With** in Nautilus, Dolphin, Nemo and others. The AppImage needs AppImageLauncher (or similar) for menu integration. |

Uninstalling on Windows removes the right-click entries.

## Keyboard shortcuts

| Key | Action |
|---|---|
| Ctrl/Cmd+O | Open file |
| Ctrl/Cmd+N | New window |
| Ctrl/Cmd+S | Save screenshot |
| F | Fit to view |
| 0–6 | Iso, Front, Back, Left, Right, Top, Bottom |
| W / E / G / P | Wireframe / Edges / Grid / Perspective ↔ Ortho |

## Development

Requires Node.js 20 or later.

```bash
npm install
npm start                 # build the renderer bundle and launch the app
npm start -- samples/box.3mf   # launch with a file, like the right-click menu does
npm test                  # Electron smoke test (on Linux, use xvfb-run -a npm test)
npm run dist              # build installers for the current OS into dist/
```

Project layout:

```
src/main/main.js        Electron main process: windows, menus, file opening (argv, macOS open-file, single instance)
src/main/preload.js     Safe IPC bridge for the renderer
src/renderer/app.js     Three.js viewer and UI
src/renderer/loaders.js File parsing (STL/3MF/OBJ) and mesh statistics
build/installer.nsh     Windows right-click menu registry entries
electron-builder.yml    Packaging and macOS/Linux file associations
samples/                Small test models (regenerate with npm run samples)
```

Every push to `main` builds all platforms and publishes (or updates) the GitHub release named after the `version` in `package.json`. To make a new release, bump that version.

## License

MIT
