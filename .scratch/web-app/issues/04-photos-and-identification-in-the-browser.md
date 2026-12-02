# 04: Photos and Identification in the browser

**What to build:** On the website a Member can take a photo of a Plant (on iPhone the picker offers Take Photo) or choose one, and get the same Identification, Species search and Care suggestions as on Android.

**Blocked by:** 02 (The app runs in a browser)

**Status:** ready-for-agent

- [ ] Photos come from the browser's image picker, are resized and compressed as on Android, and upload from a Blob to the private photo storage
- [ ] Plant photos display on web with the same signed URLs as on Android
- [ ] Identification from a new photo, the later "different Species?" check, Species search and Care suggestions (with credits) all work on web
- [ ] Failures show the same messages as on Android
- [ ] Android photo handling is unchanged
