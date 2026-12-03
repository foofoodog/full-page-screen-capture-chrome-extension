# Full Page Screen Capture

A Manifest V3 Chrome extension for capturing full-page screenshots and annotating them in a built-in Flameshot-style editor before copying or downloading.

## Features

- **Full-Page & Visible-Tab Capture**: Temporarily sets browser zoom to 100% during capture (restoring your original zoom afterward) and stitches the entire webpage into a full-resolution PNG (`Alt+Shift+P` or click the extension icon). Press `Alt+Shift+V` (or click **Visible Tab Only** in the popup) to skip scrolling and grab only the current viewport. Extremely tall pages that exceed Chrome's canvas limits are proportionally downscaled to stay in a single image.
- **Built-In Annotation Editor**: Opens directly after capture so you can mark up screenshots without leaving the browser.
- **Annotation Tools**:
  - **Arrow (`A`)**: Directional arrows with filled arrowheads (hold `Shift` to snap to 45-degree angles; right-click for dashed style).
  - **Rectangle (`R`) & Circle/Ellipse (`C`)**: Outlined shapes (hold `Shift` for squares/circles; right-click for dashed stroke and translucent or solid fill).
  - **Line (`L`)**: Straight lines (hold `Shift` to snap to 45-degree angles; right-click for dashed style).
  - **Pencil (`P`) & Highlighter/Marker (`M`)**: Freehand drawing and semi-transparent highlighting (hold `Shift` to snap horizontally or vertically).
  - **Text (`T`)**: Click anywhere to type multi-line text directly on the screenshot (right-click for font family, font size, and background pill toggle).
  - **Pixelate/Blur (`B`)**: Drag over sensitive details to pixelate them.
  - **Step Counter (`N`)**: Click to place auto-incrementing numbered badges.
  - **Ruler (`U`)**: Drag to measure distance with 1/10-inch & millimeter ticks (`in | mm`) or pixel & point ticks (`px | pt`); right-click to switch units, and hold `Shift` to snap to 45-degree angles.
  - **Crop (`X`)**: Drag to select a region, then press `Ctrl+C` to copy, `Ctrl+X` to cut, `Ctrl+Shift+X` to cut and float in place as a movable layer, `Delete` to remove, or `Enter` to crop (right-click **Crop** for **Fill on delete** to fill cut/deleted areas with the active color instead of transparent). With 1 pasted image selected, switching to Crop (`X`) crops that image in place.
  - **Bucket Fill (`F`)**: Click a transparent or solid region to flood-fill it with the active color.
  - **Eraser (`E`)**: Paints directly onto the base image using the active color without creating selectable annotation layers.
  - **Select/Move (`V`)**: Click or drag a marquee to select elements (`Shift`+click to multi-select), move, nudge (`Arrow` keys, `Shift+Arrow` for 10px), resize via grab handles, duplicate (`Ctrl+D` or `Alt+Drag`), reorder z-order (`[` / `]`, `Shift+[` / `Shift+]`), recolor, group (`Ctrl+G`), ungroup (`Ctrl+Shift+G`), or delete (`Del`/`Backspace`), including pasted images (`Ctrl+V`).
- **Styling, Navigation & Persistence**: 8 color swatches plus a custom color picker, 4 stroke-size presets, `Ctrl + Wheel` cursor-centered zoom, `Ctrl + Drag` panning, toggleable alignment grid (`G`), grid snapping & smart alignment guides (configurable in Extension Options), full Undo/Redo (`Ctrl+Z`, `Ctrl+Y` / `Ctrl+Shift+Z`), and automatic persistence of your last-used tool, color, thickness, and text/shape options.
- **Copy & Paste Workflow**:
  - **Copy Image (`Ctrl+C`)**: Renders the screenshot and all annotations at full resolution and copies the PNG to your clipboard for immediate pasting.
  - **Download PNG (`Ctrl+S`)**: Saves the annotated full-resolution PNG to disk.
  - **Extension Options**: Configure automatic clipboard copy on capture and whether to open the annotator automatically or launch it from the popup.

## Installation

### From Release Zip

1. Download `full-page-screen-capture.zip` from the [Releases](https://github.com/foofoodog/full-page-screen-capture-chrome-extension/releases) page and unzip it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

### From Source

1. Clone this repository:
   ```bash
   git clone https://github.com/foofoodog/full-page-screen-capture-chrome-extension.git
   ```
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the cloned repository folder.

## License

MIT License. See [LICENSE](LICENSE) for details.
