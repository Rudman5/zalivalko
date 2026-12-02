# 06: Installable on the iPhone Home Screen

**What to build:** An iPhone Member opening the website in Safari sees only a short guide to adding Zalivalko to the Home Screen. From the Home Screen it opens full-screen with its own name and icon, respecting the notch and Home indicator, and the Member signs in there. Laptops and other browsers use the site normally, without any Reminder card or Reminder settings.

**Blocked by:** 02 (The app runs in a browser)

**Status:** ready-for-agent

- [ ] Web app manifest (name, icons from the app icon, standalone display, theme colours) plus the Apple meta tags and Home Screen icon iOS reads
- [ ] Safe-area insets are respected in standalone mode
- [ ] A pure "what this browser gets" function returns: install guide, normal use with Reminders, normal use with "Reminders need iOS 16.4 or later", or normal use without Reminders
- [ ] Unit tests: iPhone Safari outside the Home Screen → install guide; Home Screen app with push support → Reminders; without push support → update note; iPad reporting as a Mac with touch → treated as iPad; desktop browsers and Android Chrome → no Reminders
- [ ] The root layout shows the install guide instead of sign-in when the function says so; the guide's text lives in the strings file
- [ ] Screens hide the Reminder card and Reminder settings where the function says there are no Reminders
- [ ] Android is unchanged
