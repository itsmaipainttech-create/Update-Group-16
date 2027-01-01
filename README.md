# ZACAST SmartAttend

Biometric student attendance tracking Progressive Web App (PWA) for **Zamfara College of Arts, Science and Technology (ZACAST), Gusau** — Computer Science Department.

## Live App Link

- **GitHub Pages (Live PWA):** https://itsmaipainttech-create.github.io/Update-Group-16/
- **GitHub Repository:** https://github.com/itsmaipainttech-create/Update-Group-16

> **Enable GitHub Pages (if not active yet):** Open repository **Settings → Pages**, under *Build and deployment* select **Deploy from a branch**, pick **main** and **/ (root)**, then click **Save**. Your live PWA link above will activate within a minute.

## Features

- **Fixed ZACAST Logo & Hidden Admin Access:** The circular ZACAST crest stays fixed at the top of the Student Attendance screen. Tap the logo **5 times** to open Admin Login.
- **Biometric Attendance:** Face Recognition (`face-api.js`) and Fingerprint authentication (WebAuthn) with GPS college boundary check and voice confirmation.
- **Bilingual (EN / HA):** Instant toggle between English and Hausa, plus sound mute toggle.
- **Admin Portal:** Dashboard with animated donut chart & stats, manual attendance override, department/status filters, CSV export, print report, student search/edit/disable/delete, fingerprint registration codes, weekly work days, face match sensitivity, and clear **Log Out** buttons returning straight to Student Attendance.
- **Installable PWA with Auto-Update:** Relative paths support both root domains and GitHub Pages subpaths (`/GROUP-16-/`). Pushing updates to GitHub automatically refreshes installed PWAs when reopened online.
