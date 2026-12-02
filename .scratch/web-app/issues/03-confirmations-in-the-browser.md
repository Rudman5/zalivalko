# 03: Confirmations work in the browser

**What to build:** Every confirmation and error message (deleting a Plant or Room, leaving the Household, removing a Member, a failed photo, an undone Watering) asks or tells the Member in the browser too. Today React Native's `Alert` shows nothing on web, so these silently do nothing.

**Blocked by:** 02 (The app runs in a browser)

**Status:** ready-for-agent

- [ ] One app-level dialog interface replaces every direct `Alert` use: the native `Alert` behind it on Android, an in-app modal dialog on web
- [ ] Same buttons, cancel and destructive styling on both; the web dialog is keyboard and screen-reader accessible and closes on cancel
- [ ] No direct `Alert` use is left outside the dialog interface (a house rule or a check enforces it)
- [ ] Each destructive flow is confirmed on web before it happens, and cancelling does nothing
- [ ] Android looks and behaves as before
