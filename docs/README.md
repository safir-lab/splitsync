# SplitSync

A Manifest V3 Chrome Extension that opens any two web pages side-by-side inside a single browser tab, verifies context matching, and automatically transfers structured records from the left pane into the right pane.

---

## 🌟 Key Features

1. **In-Tab Split View (Single Browser Tab)**:
   - Opens a dedicated split-screen workspace in a single tab with a **Left (Source)** pane and a **Right (Target)** pane.
   - **Draggable Divider & Quick Ratios**: Drag the center splitter bar or use the `50/50`, `60/40`, and `40/60` preset buttons to resize panes.
   - **Independent Address Bars**: Enter, navigate, or reload any URL in either pane independently.
   - **Sub-Frame Header Stripping (`declarativeNetRequest`)**: Automatically removes `X-Frame-Options` and `Content-Security-Policy` frame restrictions on sub-frames so web portals render side-by-side inside the workspace tab.

2. **Configurable URL Inputs & Persistence**:
   - Enter any Left and Right URLs directly in the popup or the split-view address bars.
   - Entered URLs are automatically saved to `chrome.storage.sync` so they are remembered the next time you open the extension.
   - Optional default URLs can also be configured in [`config.json`](../config.json).

3. **Safety Context Verification (Section & Date Match)**:
   - Continuously inspects both panes and displays a real-time status indicator in the top toolbar.
   - Transfer buttons (`Auto-Map Fields` / `Quick Sync`) remain locked unless fields match between the left and right panes.

4. **Bilingual Interface (`TR` / `EN`)**:
   - Full Turkish and English localization across the extension popup, split-view workspace, status badges, and modals.

---

## 🚀 General Workflow

1. **Launch the Workspace**:
   - Click the SplitSync icon in the Chrome toolbar.
   - Enter the **Left** (`leftUrl`) and **Right** (`rightUrl`) URLs in the popup inputs.
   - Click **⚡ Open In-Tab Split View** (`Sekme İçi Bölünmüş Görünüm Aç`).

2. **Navigate to the Target Pages**:
   - **Left Pane (Source)**: Sign in and open the source list page.
   - **Right Pane (Target)**: Sign in and open the matching target form page.

3. **Verify Context Match**:
   - Check the center status pill in the top bar:
     - **⚠️ Mismatch / Warning**: Indicates that the list isn't loaded yet, or the selected section or date differs between the left and right panes. Sync buttons are disabled for safety.
     - **✓ Matched**: Confirms that both panes show the exact same section and date.

4. **Transfer Data**:
   - Click **⚡ Quick Sync** (`Hızlı Senkronize`) to immediately transfer records to the right pane, **or**
   - Click **🧠 Auto-Map Fields** (`Alanları Otomatik Eşle`) to preview the mapping table in a modal first, then click **⚡ Apply & Sync to Form**.

5. **Review & Save**:
   - Inspect the green-highlighted rows in the right pane and click Save in the target portal.

---

## 🛠️ Local Development Installation

1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the source directory.
4. Pin the extension icon to your Chrome toolbar.
