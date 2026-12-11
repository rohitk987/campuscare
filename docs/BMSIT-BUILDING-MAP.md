# BMSIT building map

CampusCare ships a snapshot of public map outlines so setup and reporting work without a Google Maps key or live map API calls. The map represents building footprints. It does not distinguish floors or rooms. A QR selects the facility. The server checks the fresh location against the corresponding footprint, including at photo capture.

| CampusCare preset | OpenStreetMap source |
| --- | --- |
| BSN Block | [BS Narayan Block, way 307798241](https://www.openstreetmap.org/way/307798241) |
| Academic Block | [Main Block, relation 4110699](https://www.openstreetmap.org/relation/4110699), including two interior courtyards |
| Lab Block | [CV Raman Block, way 1562531313](https://www.openstreetmap.org/way/1562531313) |
| Silver Jubilee Block | [Silver Jubilee Block, way 1562531600](https://www.openstreetmap.org/way/1562531600) |
| Boys’ hostel area | Three separate outlines [north](https://www.openstreetmap.org/way/1287042066), [southeast](https://www.openstreetmap.org/way/1287042067), [west](https://www.openstreetmap.org/way/1287042068) |
| BMSIT campus | [Campus grounds, way 133125316](https://www.openstreetmap.org/way/133125316), used to prefill the site centre and radius |

The [college's hostel page](https://bmsit.ac.in/hostel-facilities.php) names A, B and C, but does not tie the letters to these map outlines. An admin picks each outline on screen and the same shape cannot be assigned to two buildings. There is no separately labelled public outline in the snapshot for Extended Academic Block. Its floors and facilities can be set up while a reporting boundary is pending.

## Setup

1. If you do not have a site yet, open **Locations → Add site → Use BMSIT campus map**. Confirm site settings and enable reporting when ready.
2. Existing BSN, Academic, Lab and Silver Jubilee records adopt the mapped outline when the building name has a unique match. Existing BMSIT workspaces with a recognised main campus get Silver Jubilee Block and its five floors automatically. For another new block, use **Locations → Add building or zone** and choose its preset. Open the building with **Edit**, select the floor and add the facilities you need.
3. Set up the hostel blocks individually and match A, B and C to the outline picker. Add additional floors and facilities, then print their QR codes from the public app.
4. Check a real phone just inside and just outside each mapped block. GPS accuracy indoors and the age of public mapping affect the result.

The coordinate snapshot in `lib/bmsit-footprints.ts` was taken from the OpenStreetMap API. To refresh, retrieve the campus bounding box and the listed ways and relation, copy the outer rings and any inner rings, and verify named features and boundary tests before release. Attribution: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License 1.0.

## Homepage campus model

The signed-in Home page draws the campus from the same OpenStreetMap building footprints, with additional mapped roads, sports ground, woodland, parking, courts and landmarks in `lib/bmsit-landmarks.ts`. The uploaded map research and BMSIT tour descriptions inform recognizable exterior details, including BSN's pyramid skylight, the Lab Block's crescent, Academic Block's open courtyards and the hostel's rooftop solar equipment. Heights, facade treatments and the placement of individual trees and roof equipment are estimates. The model uses original vector geometry. It does not embed map tiles, photos, API keys, live reports or tour content. The campus illustration is separate from reporting geofences.
