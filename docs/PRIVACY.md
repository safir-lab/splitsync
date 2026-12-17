# Privacy Policy — SplitSync

**Last Updated:** November 25, 2026

## Overview
**SplitSync** is a browser extension designed to display two web pages side by side in a single browser tab and transfer structured data between open pages within the user's browser.

## What Data We Access and How It Is Handled
1. **Webpage Content (Tables & Forms):**
   - When you click the transfer button, the extension reads table entries from the source page open in your left pane and populates the corresponding form inputs on the target page open in your right pane.
   - This processing happens **entirely locally in your browser's memory**. Page data is never stored persistently, logged, or transmitted to any external server.

2. **User Preferences & Extension Settings:**
   - The extension stores your interface language preference (`tr` or `en`), saved pane URLs, and custom field mapping rules using Chrome's built-in `chrome.storage.sync` and `chrome.storage.session` APIs.
   - Data stored in `chrome.storage.sync` is synced by Google Chrome across browsers where you are signed in with your Google account, subject to Google's Privacy Policy.

## Data Sharing and Third-Party Services
- We **do not** collect, transmit, sell, or share any personal data, records, authentication credentials, or browsing history with any first-party or third-party servers.
- The extension does not include any analytics, telemetry, tracking scripts, or advertisements.

## Data Retention and Deletion
- Temporary session state (`chrome.storage.session`) is automatically cleared when you close your browser.
- Saved preferences (`chrome.storage.sync`) remain in your browser profile until you clear them or uninstall the extension. Uninstalling the extension immediately removes all stored extension data.

## Changes to This Policy
Any updates to this privacy policy will be reflected on this page with an updated revision date.

## Contact
If you have questions regarding this privacy policy or the extension's data practices, please contact the extension maintainer.
