# Zalivalko

A mobile app that reminds a household when each of its houseplants needs watering, and records who watered what.

## Language

### Plants and places

**Household**:
The group of people who share one set of plants and their watering duties.
_Avoid_: Family, home, account, group

**Member**:
A person who belongs to a Household. A person can be a Member of several Households, and has one of them open at a time: the app shows only the open one, while their Reminders come from all of them.
_Avoid_: User, owner

**Room**:
A named place in the Household's home that groups Plants (e.g. "Living room", "Balcony").
_Avoid_: Location, area, space

**Plant**:
One physical plant the Household cares for, living in exactly one Room, with a name, description, photo and Watering interval.
_Avoid_: Flower, item

**Name**:
What the Household calls a Plant (e.g. "Big monstera"). Every Plant has one.
_Avoid_: Title, label

**Species**:
The botanical identity of a Plant (e.g. *Monstera deliciosa*). Optional; a Plant may have no known Species.
_Avoid_: Type, kind, variety

### Identification and care

**Identification**:
Determining a Plant's Species from one or more photos of it.
_Avoid_: Lookup, recognition, scan

**Care suggestion**:
A proposed description and summer and winter Watering intervals for a Species, which the Household can accept or edit.
_Avoid_: Lookup, care info, prefill

### Watering

**Watering interval**:
How many days a Plant should go between Waterings. Each Plant has a summer and a winter Watering interval.
_Avoid_: Frequency, schedule

**Winter**:
The part of the year, set once per Household (default 1 November to 28 February), when Plants use their winter Watering interval. The rest of the year is summer.
_Avoid_: Season, dormancy

**Due date**:
The day a Plant next needs Watering: its last Watering plus the Watering interval in force on the day of that Watering.
_Avoid_: Deadline, next watering

**Watering**:
A recorded act of a Member watering a Plant at a particular time.
_Avoid_: Check-off, log entry, completion

**Agenda**:
The main screen: the Household's Plants grouped by when they are due (Overdue, Today, Tomorrow, This week, Later, Watered today).
_Avoid_: Dashboard, home, Needs water

**Reminder**:
A notification telling a Member that a Plant is due for Watering. Every Member gets Reminders unless they have muted that Plant or paused all Reminders.
_Avoid_: Alert, alarm, task

**Reminder style**:
A Member's choice between one Reminder per due Plant (the default) and a single daily **digest** listing every due Plant, with a Watered all button.
_Avoid_: Notification mode, summary

**Mute**:
A Member choosing not to get Reminders for one Plant. It affects only that Member.
_Avoid_: Opt out, unsubscribe, ignore
