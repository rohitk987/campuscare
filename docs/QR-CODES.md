# Room QR codes

Each room or area in CampusCare can have a printed QR code by its door. Scanning it opens CampusCare at that room, so the reporter skips choosing the site, building, floor and room. The server checks that the phone's location is inside the room's building, and checks again when the photo is taken. Staff then verify the report.

## How it works

- A code holds `https://<the address it was printed from>/?at=<room id>`, using the room's existing id. Printing another label does not create a new room or change its ID.
- After sign-in (or straight away, if the phone is already signed in), the report form opens with the room chosen. The address bar drops the `?at=` part, so refreshing doesn't open the form again.
- CampusCare takes the room and floor from the QR code and keeps them fixed for the report. For BSN CR303, the phone's reported point must be inside BSN Block. There is no separate campus boundary check in the QR flow. The reading must be recent and within the admin's accuracy setting, but the entire accuracy circle does not have to fit inside the building.
- A code for a room that no longer exists, or one this account can't report in, shows a message instead of opening the form.
- The codes are drawn in the browser by `lib/qr.ts`; no outside service is involved. A room link makes a version 5 code (37 × 37 modules) at error correction level M.

## Adding rooms and printing as you go

These BMSIT floor presets are available under **Locations → Add building or zone**.

| Building | Floors |
| --- | --- |
| BSN Block | 6: ground to 5th |
| Lab Block (CV Raman Block) | 6: ground to 5th |
| Academic Block | 4: ground to 3rd |
| Silver Jubilee Block | 5: ground to 4th |
| Boys’ Hostel A, B and C | Separate buildings with 3, 4 and 5 levels respectively, counting ground |

Floor counts include the ground floor, as the pilot's main admin gave them. BSN Block's matches Seminar Hall 510 on its 5th floor, in the college's newsletters. SJB Block is placed at the Silver Jubilee wing beside the Academic Block on the campus map. You can add or rename floors in Locations when the campus layout changes.

In **Locations**, choose **Edit** on the building, select a floor and choose **Add facility**. Enter its name and type, such as a classroom, lab, lift, water purifier, washroom or other facility. Add the four BSN lifts separately with distinct names. Use **Rename floor** or **Edit** beside a facility to make corrections. Labels already printed for active facilities keep working after a rename or floor change.

For building boundaries and hostel setup, see [BMSIT building map](BMSIT-BUILDING-MAP.md).

For faculty access, approve the member's college email under **People** and enable **Faculty member**. Set **Faculty only** on the facility. Students cannot see it or report there, even with its QR. Administrators can manage the entry, and authorised staff can handle its private reports. Place the labels inside the faculty area.

## Printing labels

1. Open **Locations → Edit** on the building. Choose **Print building QR codes**, **Print floor QR codes**, or **Print QR** beside one facility.
2. Tick the rooms you want and choose **Print**. Labels come out six to an A4 page, about 95 × 92 mm each with a 50 mm code, which scans comfortably from about half a metre. Cut along the dashed lines.
3. Print from the public address, https://campuscare-dln.pages.dev. A code opens the address it was printed from, and the dialog warns you if that isn't an `https://` address.

A code follows the room's id, so it keeps working if the room is renamed. A room that is deleted and added again needs a new label.

## Pilot: CSBS, BSN Block (from 9 Dec 2026)

- **Building:** BSN Block, with the preloaded BS Narayan Block outline. For an existing setup, choose **Edit building → Use mapped outline**.
- **3rd floor:** BSN 301, BSN 302, BSN 303.
- **4th floor:** Charles Babbage Lab, Von Neumann Lab.
- **Check on site:** scan a label on each floor and run the location check with Wi-Fi turned on, which improves indoor accuracy. If the phone places you outside the outline while you are inside, try closer to a window and recheck the reported accuracy.

## Limits

- A code proves nothing on its own; a photo of a label can be shared. The location check, the fresh photo and staff review are what stop false reports.
- A reading outside the selected building is refused. In overlapping building boundaries or with inaccurate or spoofed readings, GPS alone cannot establish physical presence. The QR identifies the room, and staff review the photo and report.
- Anyone can print a sticker that points elsewhere. Tell students to sign in only on campuscare-dln.pages.dev; every label shows that address under the code.
