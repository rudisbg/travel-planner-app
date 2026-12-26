# How to add things to the travel planner

This folder belongs to a travel planning app on this computer. You can read the
trips and add to them by saving a file. The app picks it up within a few
seconds, or the next time it is opened.

## What is here

- `trips/`: one file per trip, rewritten by the app after every change. Read only. Editing these files does nothing.
- `inbox/`: save your file here.
- `results/`: what happened to each file, named after it.
- `done/`: files the app has taken in.

## Steps

1. Read the trip's file in `trips/` first, so you know its dates, its people and what is already there.
2. Save one `.json` file in `inbox/`, with a new name each time, such as `porto-ideas-1.json`.
3. After a few seconds, read `results/porto-ideas-1.result.json`. If it lists problems, fix only those
   entries and save them as a new file. Everything else is already in.

If no result appears, the app is closed. The person needs to open it.

## The file

```json
{
  "add": [
    { "type": "trip", "name": "Weekend in Porto", "startDate": "2027-10-08", "endDate": "2027-10-11", "people": 4, "timeZone": "Europe/Lisbon" },
    { "type": "item", "trip": "Weekend in Porto", "kind": "flight", "title": "Flight to Porto", "booked": true,
      "startDate": "2027-10-08", "startTime": "07:15", "startZone": "Europe/Riga", "endTime": "09:40", "endZone": "Europe/Lisbon",
      "place": "Riga", "endPlace": "Porto", "price": 120 },
    { "type": "item", "trip": "Weekend in Porto", "kind": "stay", "title": "Apartment by the river", "place": "Porto",
      "startDate": "2027-10-08", "endDate": "2027-10-11", "price": 420, "basis": "total", "rating": "8.9 / 10", "link": "https://example.com/apartment" },
    { "type": "item", "trip": "Weekend in Porto", "kind": "food", "title": "Try the fish market", "info": "An idea without a day yet." }
  ],
  "change": [
    { "id": "the id from the trip file", "set": { "startTime": "10:30" } }
  ],
  "remove": [
    { "id": "the id from the trip file" }
  ]
}
```

Leave out the parts you don't need. New things go straight into the app, where
the person can undo them. Changes and removals wait until the person approves them.

## Stays and prices

- A stay with `"booked": false` is an option to compare. It shows in the app's Stays tab, next to the other stays
  for the same place and days. Add as many options as you like. The person picks one, and it reaches the
  calendar once it is booked.
- To compare ways to split the nights, use plans. `"plan": "A"` is the first one. The next free letter starts a new
  plan, so 5 nights in one place can be plan A, and 3 nights and 2 nights can be plan B.
- Only a stay is priced for the group: say with `basis` what the price covers. **Every other price is for one
  person.** If you found a price for the whole group, divide it first.

## Trip fields

| Field | Meaning |
| --- | --- |
| `name`, `startDate`, `endDate` | Needed. Dates are `YYYY-MM-DD`. |
| `people` | How many people are going. Stays are split by this number. |
| `destinations` | Places, as text. |
| `timeZone` | Such as `Europe/Vienna`. |
| `notes` | Free text. |

## Item fields

| Field | Meaning |
| --- | --- |
| `trip` | Needed. The trip's name or id. |
| `kind` | Needed. `flight`, `train`, `bus`, `ferry`, `car` (rental), `drive`, `stay`, `activity`, `concert`, `hike`, `food` or `other`. |
| `title` | Needed. |
| `booked` | `true` only when it is really paid for or reserved. Ideas are `false`, which is what you get if you leave it out. |
| `startDate`, `startTime`, `endDate`, `endTime` | `YYYY-MM-DD` and 24-hour `HH:MM`. They must fall inside the trip. Leave them out for an idea without a day. A stay's `endDate` is the day of leaving. |
| `startZone`, `endZone` | Only when they differ from the trip's time zone, such as a flight's departure. |
| `place`, `endPlace` | Where it is, or where it goes from and to. |
| `price` | A number, in euros. For one person, except for a stay. Convert other currencies and say so in `info`. |
| `basis` | Stays only. What `price` covers: `total` (the whole stay for everyone), `person` (the whole stay for one person) or `night` (one night for everyone). Give the price as you found it. The app works out the rest. |
| `people` | Stays only, and only when fewer or more people share it than are on the trip. |
| `plan` | Stays that are not booked only. The letter of the plan it belongs to. Plan A when left out. |
| `rating` | Stays only, as text, such as `8.9 / 10`. For a campsite say where the car goes, for a hut how to get there. |
| `payment` | Stays only. `online`, `arrival` or `free`. |
| `deposit` | A refundable deposit. It is not counted as a cost. |
| `info` | Opening hours, how to get there, what to bring. |
| `link` | A web address starting with `https://`. |
| `reference` | A booking reference. |

Don't guess prices, times or links. Leave a field out when you don't know it.
