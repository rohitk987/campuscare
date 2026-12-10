# Room QR codes

Each room or area in CampusCare can have a printed QR code by its door. Scanning it opens CampusCare at that room, so the reporter skips choosing the site, building, floor and room. The rest of a report is unchanged: the location check must still put the reporter in that room's building, the photo must be taken there and then, and staff still verify every report.

## How it works

- A code holds `https://<the address it was printed from>/?at=<room id>`, using the room's existing id. Nothing new is stored, so there is no database change.
- After sign-in (or straight away, if the phone is already signed in), the report form opens with the room chosen. The address bar drops the `?at=` part, so refreshing doesn't open the form again.
- The room can't be changed in a scanned report. If the location reading doesn't place the reporter in the room's building, the form says so and goes no further, so nobody can report a room they aren't at. Running the check again helps when the first reading indoors was poor. To report somewhere else, close the form and use **Report an issue**, which works as before.
- A code for a room that no longer exists, or one this account can't report in, shows a message instead of opening the form.
- The codes are drawn in the browser by `lib/qr.ts`; no outside service is involved. A room link makes a version 5 code (37 × 37 modules) at error correction level M.

## Adding rooms and printing as you go

Admins survey the campus with **Locations → Add rooms**, at the top of the page. The buildings and their floors are fixed (`lib/campus.ts`):

| Building | Floors |
| --- | --- |
| BSN Block | 6: ground to 5th |
| Lab Block (CV Raman Block) | 6: ground to 5th |
| Academic Block | 4: ground to 3rd |
| SJB Block | 5: ground to 4th |
| Boys’ Hostel (A, B, C blocks) | A Block 3, B Block 4, C Block 5: ground to 2nd, 3rd and 4th |

Floor counts include the ground floor, as the pilot's main admin gave them. BSN Block's matches Seminar Hall 510 on its 5th floor, in the college's newsletters. SJB Block is placed at the Silver Jubilee wing beside the Academic Block on the campus map. If a count or a place is wrong, change `lib/campus.ts`.

1. Choose the **Building** and the **Floor**.
2. Type the **Room number or name**, for example `301` or `Charles Babbage Lab`, and choose **Add room**. Turn on **Private area** first for washrooms, hostel rooms and the like; it switches off again after each room.
3. Choose **Print its QR code** to print that room's label straight away, or use the floor's list to print one room or **Print all** on that floor.

Building and floor stay chosen after each room, so a whole floor goes in quickly. A room name already on that floor is refused, whatever its case.

A building already saved under Locations is used when its name matches, for example `BSN Block` or `CV Raman Block`. A building that isn't set up yet is added with its first room, at its place on the campus map (drafted from OpenStreetMap building outlines), under the site whose circle holds it. You can adjust its centre and radius under Locations. Floors that a building's saved rooms already use stay listed after the fixed ones. The building editor's **Add room or area** offers the same fixed floors for these buildings.

## Printing labels

1. Open **Locations**, find the building, and choose **Print QR codes**. Admins only; the button appears once the building has rooms. (From **Add rooms**, the same sheet opens with just the rooms you chose ticked.)
2. Tick the rooms you want and choose **Print**. Labels come out six to an A4 page, about 95 × 92 mm each with a 50 mm code, which scans comfortably from about half a metre. Cut along the dashed lines.
3. Print from the public address, https://campuscare-dln.pages.dev. A code opens the address it was printed from, and the dialog warns you if that isn't an `https://` address.

A code follows the room's id, so it keeps working if the room is renamed. A room that is deleted and added again needs a new label.

## Pilot: CSBS, BSN Block (from 9 Dec 2026)

- **Building:** BSN Block, with its centre and radius set while standing at the block (Locations → BSN Block → Edit → **Use current position**). The radius should cover the whole block.
- **3rd floor:** BSN 301, BSN 302, BSN 303.
- **4th floor:** Charles Babbage Lab, Von Neumann Lab.
- **Check on site:** scan a label on each floor and run the location check with Wi-Fi turned on, which improves indoor accuracy. If the form says the reading doesn't place you in BSN Block while you're inside it, enlarge the building's radius (for example to 50 m) or move its centre.

## Limits

- A code proves nothing on its own; a photo of a label can be shared. The location check, the fresh photo and staff review are what stop false reports.
- The location check catches a label taken to another building, but not one moved to another room in the same building. Staff see the room on every report, and a wrong label can simply be replaced.
- Anyone can print a sticker that points elsewhere. Tell students to sign in only on campuscare-dln.pages.dev; every label shows that address under the code.
