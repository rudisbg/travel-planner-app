# Patch notes

What changed in each version of the travel planner, newest first.

## 0.5.3

### New

- **Move a whole trip.** Change the first and last day under Edit trip, and the app asks whether everything in it should move along. You can undo it.
- **Close pins become one number.** Pins that would cover each other on the map are now a circle with how many there are. A click zooms in until they come apart, and pins in the same spot spread out around it.
- **The map comes closer** when you pick a place in the list or add a new one.
- **The app opens where you left it,** with the same size and in the same spot on your screen.
- **Other travel.** A flight, train or ferry in the calendar that isn't part of getting from one stay to the next, such as a day trip, now shows in the Transport tab and counts in its costs.

### Changed

- Prices show with a comma everywhere, as in €19,50, and so do distances. Typing a point still works.
- Plans from the calendar stand under their own type on the Map tab, together with your saved places, with their day behind them. They have an Edit button there too, and a change shows in the calendar as well.
- Map look: the details of a plan lie in a wide, low box above the calendar and no longer cover its buttons.
- The Night colour of the Classic look is light blue instead of green.
- Dates can be typed in more ways, such as `6 may` or `6/5`. Without a year the app takes the one that fits the trip.
- The sentence box understands more, such as `train lisbon to porto`, `dinner at 8`, `14h30`, `tomorrow`, `on the 12th`, `free` and `€60 total`, which it divides by the people going.
- Something you type and then close with Esc is no longer gone at once. The app asks first.
- The temperature and 12-hour clock settings are gone. Nothing in the app showed a temperature, and times are always in 24 hours.

### Fixed

- The place search tries again by itself when it gets no answer, so you don't need to restart the app after your internet was gone. It says whether your internet or the search service is the problem, and larger cities are found without either. The map does the same.
- Time fields no longer fill in minutes while you type, and a click selects the time so you can type over it.
- The map and its list always fit the window. A long list scrolls inside its own box.
- A double click no longer adds something twice.
- A new cover photo is only kept when you press Save, and a detached ticket can be brought back with Undo.
- Restoring a backup leaves your trips as they were when something goes wrong halfway, and refuses a backup made by a newer version of the app.
- An empty number of people is no longer saved as one person.
- Transport: choosing how to go no longer jumps to the next gap, a train on the day before or after you change towns is found, and driving your own car no longer asks to be confirmed as booked.
- Map look: the whole route is in view when you open a trip, long boxes show that they scroll, and a plan late in the evening comes into view when you add it. Suggestions from the AI chat no longer cover your costs.

## 0.5.2

### New

- **A second look, Map.** Your trip on one big map that fills the window, with everything else in soft white boxes on top of it: the places with what you planned there, a week by the hour in the Calendar, and your trips as pins on a world map. Pick it in Settings, under How it looks. Classic, the look you know, stays the default.
- **Seven more colours for both looks:** Lagoon, Terracotta, Forest, Winter, Old map, Night and Campfire. The map changes along. You pick the look and the colour separately.
- **Drag plans without a time** to where you want them in the day, or to another day. A plan stays right behind the one you dropped it behind, also when that one gets another time. Something without a day can be dragged onto one. With the keyboard, use Alt and the arrow keys.

### Changed

- The sentence box takes the place out of the name. `Harbour concert at Pier Hall jun 17` becomes "Harbour concert" with the place Pier Hall.
- Meals without a time stand where they usually are in the day: breakfast, brunch, lunch and dinner come between your other plans. This only sets the order, no time is filled in. A time you type, or a spot you drag it to, wins.
- Stronger contrast works in every colour.

### Fixed

- The line through the days no longer gets a scrollbar when the last trip home ends at the edge.

## 0.5.1

### New

- **One calendar in every tab.** The Calendar, Stays and Transport tabs now share the same clear look. A line shows where you sleep, and every flight, train or bus is a square on it with its icon and times.
- **Paste a Google Maps link** to put a place on the map, in the Map tab or in the place field of a plan. This also works for places the search doesn't know. A link shared from a phone doesn't always hold the exact spot, and then the app asks you to check the pin.
- **Plans show on the map.** An activity in the calendar with a place gets its own pin, with or without a time. Drag it, take it off, or put it on the map yourself when it wasn't found.
- **Suggestions while you type a place** in the calendar form, with your saved places first, then stations, airports and everything else.
- **More kinds of places.** Adventure, Entertainment and Relax are new, and so are kinds such as Cave, Gorge, Bakery, Castle, Arcade and Natural pool. The app fills in the kind from the name, and you can change it. Places you saved before are sorted into the new kinds by themselves.
- **Local times.** A flight leaves in the time of one city and lands in the time of the other, as on the ticket. The time under way and the export to Google Calendar follow that.
- **From and to.** Events show their end time as well when it is known, and the sentence box reads `10-13`, `from 10 to 13` and `10.00 - 13.10`.
- **Tap as you go** for city transport, for places where you pay with your card at the gate.

### Changed

- The place search looks close to where you stay, to your saved places and to the part of the map in view first, and says how far away each result is.
- The line on the map goes through every change of train, and follows when you change it.
- Prices can be typed with a comma or a point, so `12,50` and `12.50` are the same.
- Times are always in 24 hours, and the calendar for picking dates starts on Monday.
- Stays shows the day you check out. A stay that goes on into the next week no longer repeats its name.
- The recap of a past trip shows whole euros, and "You were here" is now "Completed".
- Single tickets for city transport no longer ask how many rides you will take. Type what one ride costs, and one line says from how many rides a day the pass pays off.
- Send to Google Maps holds your saved places, trails and planned activities, and leaves out the cities you stay in.
- "Coffee or tea" is now Café under Food, and "Architecture or ruins" is split into two.

### Fixed

- `museum 12.50€ 28.11` and other sentences with the price before the date now get both right.

### Removed

- The "Show in the calendar" buttons in Stays and Transport.

## 0.5.0

### New

- **Transport tab.** Your days, the map and the whole way through the trip in one place. Click a gap, pick a car, train, bus, flight, boat, motorbike, bike, walk, hitchhike or something of your own, and fill in the times and price, or type them in one go, such as `bus 10:05 to 11:20 €7`. One way can be ticked for several parts at once. Only what is booked goes to the calendar.
- **Compare rental cars.** Cars stand next to each other with their insurance, gearbox, deposit and whether they may go to other countries. The price is worked out for the days you need it and split over the group.
- **City tickets.** Type the price of a single ticket and of a pass, and one line says which is cheaper. Then put them on your days.
- **Recap of a past trip.** A trip that is over opens with its photos, stars, route, best moments and what it cost per person. Edit trip takes you to the usual tabs, with a new Memories tab to write it all down.
- **The map follows the way you travel.** Lines run along the roads, railways, rivers and ferry routes, with the distance, and the time by road.
- **Places are suggested while you type** in Stays and in a new trip, towns first, such as "Kranjska Gora, town, Slovenia".
- **Drag a pin** on the map to put it in the right spot.
- One more sample trip in Settings: Slovenia by car. The Lisbon one now shows the recap.

### Changed

- The app has a new icon, a folded map.
- A town wins from a mountain with the same name. Pins that were in the wrong spot because of that move by themselves, and you can undo it.
- "Add it" at a gap in the overview opens the Transport tab.
- A car or a group ticket can have one price for everyone, which the app splits.

### Removed

- Many hints and warnings about things you can see for yourself, such as the one about prices when the number of nights changes.

## 0.4.0

### New

- **Map tab.** Save food, drinks, nature, culture, swimming spots and shops for each trip. Find a place by name or click the map, sort the list by type or by stop, and put a place on a day in the calendar.
- **Hike trails.** Open a trail file (GPX) from a hiking site or a watch to see the route, its length and the climb.
- **Google Maps on your phone.** Send to Google Maps saves a file and shows how to open it on your phone.
- **Overview by place.** Every place of the trip has its own box with how you get there, where you sleep and what you do. Above them are your photo, the days left and the route on a map.
- **Missing transport.** The overview tells you when nothing takes you to the next place yet, and how many days are still free.
- **Dates, units and money.** Settings now has four ways to write dates, kilometers or miles, Celsius or Fahrenheit, and a currency.
- **Other currencies.** Type a price in any of about 70 currencies, also in one sentence, such as `museum jun 14 ¥1200`. Everything is shown in your own currency with current rates, and the price you typed stays as it was.
- **Time zone from the name.** Call a trip "Norway by train" and its time zone is picked for you. You can still change it.

### Changed

- **A new look.** Cream boxes with a dark outline on the green page.
- "Start an empty plan" in the Stays tab now starts with every night free, also when a stay is booked already. The booked stay stays booked, in its own plan and in the calendar.
- The app asks free services on the internet for the map, the place search and the exchange rates. Your trips themselves stay on your computer.

### Removed

- The wooden signs.

## 0.3.1

### New

- **Home button.** It sits at the top left of a trip and takes you to all your trips. The band with trip names is gone, and Settings is the gear at the top right.
- **Bigger trip cards.** Three next to each other and two rows in view. Scroll for more.
- **Weeks from Monday to Sunday.** Trips longer than 8 days show the weekdays once at the top of the calendar.
- **airBaltic points.** Booking.com links in the Stays tab open the way airBaltic's own link does. Enter your airBaltic Club number when you book, or no points are given.
- **More sample trips.** Add them in Settings: a month-long trip, a weekend, a day trip, a hut hike, a New Year trip and a past one.

### Changed

- Dates are written day/month/year, also where you type them.
- The nights in the Stays tab wrap by week on long trips instead of running off to the side.
- Stays are added in the Stays tab only. The sentence box in the calendar is for everything else.

### Removed

- The "Try" examples under the sentence box.
- The reminder that a flight, train or concert has no ticket file. You can still attach one.

## 0.3.0

### New

- **Stays tab.** Compare places to sleep next to each other, away from the calendar. Every stay shows its total, its price a night, per person, and per person a night.
- **Undecided is fine.** List as many options as you like and pick none of them. Press a picked one again to unpick it.
- **Plans.** Make plan A and plan B to compare different ways to split the nights.
- **Search links.** Booking.com and Airbnb open with the place, dates and number of people filled in. Campsites and mountain huts open in Google Maps.
- **Patch notes.** After each update the app shows what changed. You can read them again in Settings.

### Changed

- A stay shows in the calendar only after you confirm it as booked.
- Prices in the calendar are per person, exactly as you type them. The app no longer multiplies them by the group. Only stays are split.
- "Cost so far" shows what one person pays.

### Moved from the last version

- Stays you had not booked are now options in the Stays tab.
- Plain prices are now read as per person. Car rentals, and prices you had set as shared, were divided by the people sharing them. Have a quick look at those.

## 0.2.0

### New

- Trips, each in its own tab, with an overview of every day.
- A calendar where you add things in one sentence, such as `concert nov 22 20:00`.
- Export to Google Calendar.
- A folder that an AI chat can read and add to.
- Backups, and updates that install themselves.
