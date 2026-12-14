---
Status: accepted
---

# A person can be a Member of several Households, with one open at a time

At first a person belonged to exactly one Household, and every row-level security policy was written against `private.my_household_id()`. People asked to switch Households (a flat and a weekend house, say) without leaving one to join the other. A person now has a membership row per Household, and one Household open at a time.

`private.my_household_id()` returns the open Household, so the existing policies, Storage paths and Realtime filters still show exactly one Household and didn't have to change. Switching changes which Household is open (`switch_household`); the open choice lives in `private.open_households`, and someone no longer in the Household they opened falls back to the one they joined most recently. Creating or joining a Household opens it.

Reminders aren't limited to the open Household: the Reminder job plans every Household separately, a Reminder's Watered button records a Watering in any of the person's Households, and opening a Reminder's Plant opens its Household. Reminder settings (time, time zone, style, pause) stay the person's own, the same in every Household. Devices, Mutes, snoozes and sent Reminders belong to the person; leaving a Household removes that Household's Mutes, snoozes and sent Reminders, and the devices of someone left in no Household.

We considered keeping one membership and making "switch" mean leaving and joining again, which needed no schema change but lost the person's place (and Reminders) in the Household they left.
