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
    { "type": "item", "trip": "Weekend in Porto", "kind": "food", "title": "Try the fish market", "info": "An idea without a day yet." },
    { "type": "spot", "trip": "Weekend in Porto", "name": "Garden viewpoint", "category": "nature", "kind": "Viewpoint",
      "lat": 41.1469, "lon": -8.6236, "note": "Best at sunset." },
    { "type": "rentalCar", "trip": "Weekend in Porto", "company": "Example Cars", "size": "Compact", "seats": 5, "automatic": false,
      "price": 34, "per": "day", "partial": 7, "full": 15, "risk": { "none": 1100, "partial": 400, "full": 0 }, "deposit": 800,
      "abroad": true, "where": "Spain", "distance": "No km limit", "note": "Needs a credit card in the driver's name." }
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
- An empty new plan starts with every night free, also when a stay is already booked in another plan.
- Say with `basis` what the price of a stay covers. A car or a ticket for the whole group takes `"basis": "total"`, and
  the app divides it. **Every other price is for one person.** If you found a price for the whole group, divide it first.
- Give each price in the currency you found it in, and say which one in `currency`. The app converts it.

## Getting around

`gettingAround` in the trip's file lists every part of the way: on the way there, between the places and on the way home.
`state` says whether it still needs transport or a booking.

- A ticket that is booked is an item, such as a `train` with `"booked": true`, `place` and `endPlace`. The app finds the part it belongs to.
- Rental cars are compared like stays. Add each one you find with `"type": "rentalCar"`. The person picks one in the app's Transport tab.

## Trip fields

| Field | Meaning |
| --- | --- |
| `name`, `startDate`, `endDate` | Needed. Dates are `YYYY-MM-DD`. |
| `people` | How many people are going. Stays are split by this number. |
| `destinations` | Places, as text. |
| `timeZone` | Such as `Europe/Vienna`. The app works it out from the name and the places when you leave it out. |
| `notes` | Free text. |

## Item fields

| Field | Meaning |
| --- | --- |
| `trip` | Needed. The trip's name or id. |
| `kind` | Needed. `flight`, `train`, `bus`, `ferry`, `car` (rental), `drive`, `transfer` (any other way to travel), `stay`, `activity`, `concert`, `hike`, `food` or `other`. |
| `title` | Needed. |
| `booked` | `true` only when it is really paid for or reserved. Ideas are `false`, which is what you get if you leave it out. |
| `startDate`, `startTime`, `endDate`, `endTime` | `YYYY-MM-DD` and 24-hour `HH:MM`. They must fall inside the trip. Leave them out for an idea without a day. A stay's `endDate` is the day of leaving. |
| `startZone`, `endZone` | The app takes them from `place` and `endPlace`. Give them only when a place is hard to find by its name. Times are always the local time there, as on the ticket. |
| `place`, `endPlace` | Where it is, or where it goes from and to. For a change of train add each train as its own item. |
| `lat`, `lon`, `endLat`, `endLon` | Where `place` and `endPlace` are, in degrees. Leave them out when you are not sure, and the app looks for the place by its name. |
| `category`, `subcategory` | What a thing to do is: a `category` and `kind` from the spot fields below. The app works it out from the title when you leave it out. |
| `price` | A number. For one person, unless `basis` says something else. |
| `currency` | The currency of `price` and `deposit`, such as `JPY`. Euros when left out. |
| `basis` | For a car or a ticket: `person` or `total` (for the whole group). `person` when left out. For a stay, what `price` covers: `total` (the whole stay for everyone), `person` (the whole stay for one person) or `night` (one night for everyone). Give the price as you found it. The app works out the rest. |
| `people` | Stays only, and only when fewer or more people share it than are on the trip. |
| `plan` | Stays that are not booked only. The letter of the plan it belongs to. Plan A when left out. |
| `rating` | Stays only, as text, such as `8.9 / 10`. For a campsite say where the car goes, for a hut how to get there. |
| `payment` | Stays only. `online`, `arrival` or `free`. |
| `deposit` | A refundable deposit. It is not counted as a cost. |
| `info` | Opening hours, how to get there, what to bring. |
| `link` | A web address starting with `https://`. |
| `reference` | A booking reference. |

## Rental car fields

| Field | Meaning |
| --- | --- |
| `trip`, `company` | Needed. |
| `size`, `seats`, `automatic` | `Small`, `Compact`, `Estate`, `SUV`, `Van` or `Camper`. A number. `true` or `false`. |
| `price`, `per`, `currency` | The price for the whole car without insurance, `day` or `total`, and the currency. |
| `partial`, `full` | What partial and full insurance add to that price, per day or in total like the price. |
| `risk` | What the driver pays at most when the car gets damaged, with `none`, `partial` and `full` insurance. Use `null` for what you don't know. |
| `deposit` | How much is held as a deposit. |
| `abroad`, `where` | Whether it may be driven to other countries, and which ones. Leave `abroad` out when the rules don't say. |
| `distance`, `note`, `link` | The limit on kilometers, rules about cards and drivers, and a web address starting with `https://`. |

## Spot fields

Spots are places on the trip's map: things to see, eat or do. Use an item instead when it has a day.

| Field | Meaning |
| --- | --- |
| `trip`, `name` | Needed. |
| `category`, `kind` | Needed, and one of these pairs. `nature`: `Viewpoint`, `Hike`, `Waterfall`, `Gorge`, `Cave`, `National park`, `Park or garden`, `Zoo or aquarium`, `Other`. `adventure`: `Climbing or via ferrata`, `Kayak or rafting`, `Cycling`, `Skiing`, `Zipline or ropes course`, `Other`. `food`: `Restaurant`, `Café`, `Street food`, `Bakery`, `Dessert or ice cream`, `Other`. `drinks`: `Bar`, `Pub`, `Brewery`, `Winery or wine bar`, `Other`. `cultural`: `Museum`, `Gallery`, `Theatre`, `Castle`, `Church or temple`, `Old town`, `Architecture`, `Ruins`, `Other`. `entertainment`: `Concert`, `Festival`, `Theme park`, `Arcade`, `Sports event`, `Cinema`, `Nightclub`, `Other`. `swimming`: `Lake`, `Beach`, `River`, `Natural pool`, `Snorkelling or diving`, `Pool or water park`, `Other`. `relax`: `Spa or sauna`, `Hot spring`, `Other`. `shop`: `Market`, `Groceries`, `Clothes`, `Souvenirs`, `Other`. |
| `lat`, `lon` | Needed, in degrees, such as `41.1469` and `-8.6236`. Look them up, because a wrong place on the map is worse than none. |
| `note`, `link` | Free text, and a web address starting with `https://`. |

Don't guess prices, times, links or where a place is. Leave a field out when you don't know it.
