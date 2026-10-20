# 03: Leave and remove Members

**What to build:** Each Member has a display name, asked for once after their first sign-in and editable in Settings; the Member list (and later the Watering history) shows it instead of the email. Any Member can leave their Household. Only the Household's creator can remove another Member. When the last Member leaves, they're warned that the Household and all its Rooms, Plants, photos and history will be deleted, and on confirmation it is deleted.

**Blocked by:** 02 (Create or join a Household)

**Status:** ready-for-agent

- [ ] A Member sets a display name after first sign-in, can change it in Settings, and the Member list shows it
- [ ] A Member can leave and returns to the "not in a Household yet" screen
- [ ] The creator can remove a Member; other Members don't see the option and the backend rejects the attempt
- [ ] The last Member leaving sees a confirmation screen, and the Household and all its data (including stored photos) are deleted
- [ ] Backend integration tests cover leave, creator-only removal and last-Member deletion
- [ ] Responsive on phone and tablet
