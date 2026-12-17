# Chrome Web Store Listing — SplitSync

> Last Updated: 2026-11-25

## Store Listing

**Extension Name** [REQUIRED]
SplitSync

**Short Description (EN)** [REQUIRED]
Opens two web pages side by side in a synchronized split-view tab and automates data transfer between them.

**Short Description (TR)** [REQUIRED]
İki web sayfasını tek bir bölünmüş sekmede yan yana açar ve aralarında veri aktarımını otomatikleştirir.

**Detailed Description (EN)** [REQUIRED]
SplitSync opens two web pages side by side in a single browser tab and transfers structured table data (such as grades and daily attendance records) from the left pane to the right form with one click.

Key Features:
- Side-by-side split-screen workspace inside a single browser tab with a resizable divider
- Custom URL inputs for both the left (source) and right (target) panes, saved across sessions
- Automatic detection of matching class sections, courses, and attendance dates before transfer
- One-click transfer for both exam/project grades and daily attendance records
- Visual preview and field mapping confirmation before applying changes
- Instant visual highlighting on updated rows so users can review and verify every entry before saving
- Bilingual interface supporting Turkish and English

How to Use:
1. Click the SplitSync icon in your browser toolbar, enter the Left (source) and Right (target) URLs, and select Open In-Tab Split View.
2. Sign in to the source portal in the left pane and the target portal in the right pane, then navigate to the matching page.
3. Verify the green context match indicator in the top toolbar.
4. Click Quick Sync to automatically populate the corresponding fields on the right pane.
5. Review the highlighted fields in the target portal and click Save when satisfied.

Privacy & Security:
All page data stays strictly inside your browser session during transfer. Nothing is sent to external servers or third parties. Only your interface preferences, saved URLs, and field mapping settings are saved to your browser profile.

**Detailed Description (TR)** [REQUIRED]
SplitSync, iki web sayfasını tek bir tarayıcı sekmesinde yan yana açarak tablo ve form verilerini tek tıklamayla hatasız aktarmanızı sağlar.

Öne Çıkan Özellikler:
- Tek sekmede boyutu ayarlanabilir yan yana bölünmüş ekran çalışma alanı
- Sol (kaynak) ve sağ (hedef) paneller için özelleştirilebilir ve hatırlanan URL giriş alanları
- Aktarım öncesinde şube, ders ve tarih uyumunu otomatik kontrol eden güvenlik göstergesi
- Hem not hem de günlük yoklama (tam gün, yarım gün, geç) verilerini tek tıkla aktarma
- Aktarılan alanları yeşil vurgu ile göstererek kaydetmeden önce hızlıca kontrol etme imkanı
- Türkçe ve İngilizce dil desteği

Nasıl Kullanılır:
1. Tarayıcı araç çubuğundaki SplitSync simgesine tıklayın, Sol ve Sağ URL'leri girip Bölünmüş Sekmede Aç düğmesine basın.
2. Sol panelde kaynak portala, sağ panelde hedef portala giriş yapıp ilgili sayfaları açın.
3. Üst çubuktaki şube/ders/tarih eşleşme durumunun onaylandığını kontrol edin.
4. Hızlı Senkronize düğmesine tıklayarak verileri sağ panele otomatik doldurun.
5. Hedef sayfadaki işaretlenmiş alanları kontrol edip Kaydet düğmesine basın.

Gizlilik ve Güvenlik:
Sayfa verileri yalnızca tarayıcınız içindeki açık paneller arasında aktarılır; hiçbir dış sunucuya veya üçüncü tarafa gönderilmez.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Displays two user-specified web pages side by side in a single split-view tab and transfers structured form and attendance entries from the left pane into the right pane.

**Primary Language** [REQUIRED]
English (with Turkish localization included in `_locales/tr`)


## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 or 640×400 | ⬜ Not created | |
| Screenshot 2 [RECOMMENDED] | 1280×800 or 640×400 | ⬜ Not created | |
| Small Promo Tile [RECOMMENDED] | 440×280 | ⬜ Not created | |

### Screenshot Notes
- **Screenshot 1 (1280×800):** Capture the in-tab split view showing the source page on the left pane, the target form on the right pane, the green context match pill at the top, and transferred fields highlighted in green.
- **Screenshot 2 (1280×800):** Capture the field mapping / preview modal or the extension popup menu with the URL input boxes.


## Permissions Justification

Copy and paste these directly into the **Privacy practices** tab in the Chrome Web Store Developer Dashboard:

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | `permissions` | Required to save the user's preferred language (`TR`/`EN`), left/right pane URLs, active split-session state, and custom field mapping preferences across browser sessions. |
| `declarativeNetRequest` | `permissions` | Required to strip `X-Frame-Options` and `Content-Security-Policy` frame-ancestors headers on sub-frame requests so user-specified source and target web pages can load side-by-side inside the extension's split-view workspace frames within a single browser tab. |
| `<all_urls>` | `host_permissions` | Required because users can enter any source and target portal URLs in the popup and split-view address bars; the extension needs to load those pages side-by-side in sub-frames and run the content script inside the embedded split-view frames to read source tables and populate target forms. |


## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No personal or page data is collected or transmitted off-device. User configuration settings (saved URLs, language preference, and field mapping rules) are stored via `chrome.storage.sync` (synced by Google Chrome to the user's own Google profile).

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | Read locally in-browser only to match entries between the two open panes; never stored or transmitted. | No |
| Health info | No | No | N/A | No |
| Financial info | No | No | N/A | No |
| Authentication info | No | No | N/A | No |
| Personal communications | No | No | N/A | No |
| Location | No | No | N/A | No |
| Web history | No | No | N/A | No |
| User activity | No | No | N/A | No |
| Website content | No | No | Table and form values are read locally in memory and written directly into the target form in the adjacent pane; never stored externally or sent to any server. | No |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes


## Privacy Policy

**Privacy Policy URL** [REQUIRED]
Host `PRIVACY.md` (included in this repository) and paste the live URL into the Chrome Web Store Privacy tab.


## Developer Info

**Publisher Name** [REQUIRED]
SplitSync

**Contact Email** [REQUIRED]
<!-- Enter the monitored developer contact email in the Developer Dashboard -->

**Support URL / Email** [RECOMMENDED]
<!-- Support URL or support email -->


## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.1.3 | 2026-11-25 | Anonymized branding to SplitSync, replaced icon with a two-way arrow icon, removed URL restrictions in manifest and DNR rules, and persisted user-entered URLs in popup inputs. | Ready |
| 1.1.1 | 2026-11-17 | Removed unused `tabs` and `scripting` permissions and removed `web_accessible_resources`. | Ready |
| 1.1.0 | 2026-11-12 | Added Chrome Web Store metadata, short name localization (`en`/`tr`), minimum Chrome version requirement, and store documentation. | Initial |


## Review Notes

### Known Issues / Limitations
- Exclude `.git/`, `_metadata/`, `docs/` (`CHROMEWEBSTORE.md`, `PRIVACY.md`, `README.md`), and `pack.ps1` when creating the submission `.zip` (handled automatically by `pack.ps1`).
