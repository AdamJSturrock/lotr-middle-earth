# Middle-earth Locations Visual & Architectural Reference Bible

> **Master 3D WebGPU & Cinema Production Reference** spanning Peter Jackson's *The Lord of the Rings* & *The Hobbit* trilogies **and** Amazon Prime's *The Rings of Power* (Seasons 1 & 2).
>
> - **Machine-readable dataset:** [`docs/locations_reference.json`](./locations_reference.json) (`25` structured realm profiles with hex palettes, PBR parameters, elevations, sightlines, hero props, and verified public reference links).
> - **World Engine:** `public/crossing/middleEarthTerrain.mjs`, `public/crossing/middleEarthWorld.mjs`, `public/crossing/middleEarthStream.mjs`.

## Contents

1. **Group A — Gondor, Mordor, Southlands, Pelargir & Númenor**
   - Minas Tirith, Osgiliath, Pelargir (*RoP* S2), Minas Morgul & Cirith Ungol, The Black Gate (Morannon) & Dagorlad, Mount Doom (Orodruin) & Gorgoroth (*LOTR* + *RoP* S1), Barad-dûr, Southlands / Tirharad / Ostirith (*RoP* S1), Númenor (Armenelos & Rómenna, *RoP* S1/S2).
2. **Group B — Rohan, Isengard, Fangorn, Misty Mountains, Khazad-dûm, Rivendell & Lothlórien**
   - Isengard & Tower of Orthanc, Helm's Deep (Hornburg & Deeping Wall), Edoras & Meduseld, Fangorn Forest, Dual-Era Khazad-dûm / Moria (*RoP* Golden Age + *LOTR* Third Age Ruin), Caradhras / Misty Mountains / Mirrormere, Rivendell (Imladris), Lothlórien (Caras Galadhon).
3. **Group C — Lindon, Grey Havens, Eregion, Eriador, Shire, Wilderland, Erebor & Rhûn**
   - Lindon & Grey Havens (*RoP* + *LOTR*), Eregion / Ost-in-Edhil (*RoP* S1/S2), The Shire & Hobbiton, Bree & Weathertop (Amon Sûl), Erebor & Dale, Lake-town (Esgaroth), Mirkwood & Thranduil's Halls, Rhûn (Stoor Canyon & Caras Gaer, *RoP* S2).

---

# Group A — Gondor, Mordor, Southlands, Pelargir & Númenor

# Middle-earth 3D WebGPU World & Cinema Reference Bible
## Group A — Gondor, Mordor, Southlands, Umbar Lineage & Númenor

> **Scope:** Production-ready visual, architectural, scale, PBR material, lighting, camera, and asset reference spanning Peter Jackson's *The Lord of the Rings* trilogy (Wētā Workshop / Wētā Digital, Alan Lee, John Howe) and Amazon Prime's *The Lord of the Rings: The Rings of Power* Seasons 1 & 2 (Ramsey Avery, Kristian Milsted, ILM, RSP, DNEG, Wētā).  
> **Usage:** Designed directly for 3D WebGPU / Three.js scene assembly, Blender & Tripo hero-asset modeling, procedural architecture generation, and volumetric atmosphere/LUT calibration.

---

## Cross-Region Architectural & Visual Continuity Arc

Group A captures two monumental visual transformation arcs across the Second and Third Ages—essential for keeping shader palettes, masonry motifs, and silhouette DNA coherent across the 3D world:

1. **The Númenórean Stone Lineage (Golden Age → Colonial Decay → Fortress → Corruption):**
   - **Númenor (Armenelos & Rómenna):** Sunlit Istrian white marble, burnished gold trim, classical Venetian/Greco-Roman arches, monumental welcoming sea-statues, vertical canal infrastructure.
   - **Pelargir (RoP S2):** Colonial white-stone aqueducts, terraced arches, and harbor quays in weathered decay—mossy limestone, stranded wooden ship hulks, damp estuary reeds.
   - **Osgiliath (LOTR TTT/ROTK):** High-imperial dual-bank Gondorian marble and arched stone bridges broken by civil war and siege—Byzantine/Romanesque domes reduced to skeletal ribs in battle smoke.
   - **Minas Tirith (LOTR ROTK):** The surviving bastion of Gondor—7 concentric white limestone tiers pinned to Mount Mindolluin's dark rock spur, stripped of Númenor's gold into austere, defensive verticality.
   - **Minas Morgul & Cirith Ungol (LOTR ROTK):** The nightmare inversion of Gondorian geometry—identical Númenórean stonework twisted into crooked spires, spiked with rusted Mordor iron, and drenched in spectral pale-green corpse-light.
2. **The Birth & Forging of Mordor (Verdant Valley → Cataclysm → Volcanic Industrial Empire):**
   - **Southlands / Tirharad / Ostirith (RoP S1):** Lush green alpine valley, earthen timber-and-thatch frontier cottages, ancient Elven ridge watchtower over a concealed columnar-basalt dam.
   - **Mount Doom / Gorgoroth (RoP S1 Eruption → LOTR ROTK):** Phreatomagmatic steam cataclysm transforming fertile pasture into a black scoria slag plateau beneath a 4,500-foot stratovolcano and choking pyroclastic ash cloud.
   - **Barad-dûr & The Black Gate (LOTR TTT/ROTK):** Volcanic basalt fused with brutalist Gothic forged-iron buttresses, jagged spikes, colossal chain-driven gates, and the incandescent Eye of Sauron.

---

## 1. Minas Tirith (LOTR: *The Return of the King*)

### Overview & Visual Identity
The White City of Gondor (originally *Minas Anor*, Tower of the Sun), carved into the eastern shoulder of **Mount Mindolluin** at the eastern termination of the White Mountains. It acts as an immense stone prow thrusting out into the flat green expanse of the **Pelennor Fields**, maintaining a direct strategic sightline east across the ruined crossing of Osgiliath toward the Ephel Dúath and the looming red glow of Mordor.

### Architectural Silhouette & Massing Grammar
- **7 Concentric Stepped Tiers:** Semi-circular stepped fortress walls ascending the mountainside, with each level offset around a central rocky spine so that successive gates face alternating directions (northeast / southeast) to break siege momentum.
- **The Keel Prow Pier:** A razor-sharp, ship-prow-shaped wedge of sheer bedrock and dressed masonry jutting dramatically eastward from Tier 1 all the way up to the Citadel on Tier 7, splitting the city into north and south wings and terminating in a cantilevered overlook directly above the Great Gate.
- **The Citadel & Tower of Ecthelion:** Crowning the 7th tier is the Court of the Fountain (home of the **White Tree of Gondor**), the arched Hall of the Kings, and the slender, tapering cylindrical spire of the **White Tower of Ecthelion** capped by a pointed dome and fluttering Gondorian banner.
- **Outer Defenses:** The **Great Gate** pierces the 1st-tier curtain wall on the eastern axis, flanked by twin bastion towers and battlements; miles beyond across the Pelennor Fields lies the **Rammas Echor**, a low, wide-perimeter defensive stone ring wall stretching from Mindolluin's foothills to the river docks of Harlond.
- **Architectural Vernacular:** Drawn from Mont-Saint-Michel (vertical island-abbey compression), Byzantine domes, Romanesque round arches, and high-medieval Gothic flying buttresses and rose/lancet windows.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Primary Masonry | Bleached ivory/cool-white Gondorian limestone ashlar blocks | `0.72–0.85` | `0.0` | Subtle warm dust accumulation at base tiers; vertical rainwater streaking |
| Citadel Marble | Polished pale cream marble pavers & fluted columns | `0.32–0.48` | `0.0` | Slight specular sheen in Court of the Fountain & White Tree plaza |
| Mindolluin Bedrock | Fractured dark blue-grey alpine shale & granite cliff | `0.88–0.96` | `0.0` | Sharp faceted strata contrasting strongly against bright white walls |
| Great Gate Doors | Iron-bound dark oak & cast-steel relief plates (Tree & Stars motifs) | `0.45–0.65` | `0.75–0.85` | Heavy riveted banding, soot-darkened hinges |
| Rooftops & Domes | Weathered slate-grey & pale oxidized stone tiles | `0.68–0.82` | `0.05` | Multi-tone variation across 1,000+ densely packed houses |

*Lore vs. Film Material Note:* In Tolkien's text, the outermost first wall is made of indestructible black Orthanc-stone; in Peter Jackson's *ROTK*, Wētā unified all seven tiers in luminous white/ivory stone to maximize silhouette clarity against Mindolluin and the dark storm clouds of Mordor.

### Color Palette (Hex Codes)
- **Sunlit White Stone:** `#EAE6DC`
- **Shaded Limestone / Tier Crevice:** `#9C9A93`
- **Mindolluin Slate Cliff:** `#42484F`
- **Great Gate Forged Iron:** `#2B2E33`
- **Pelennor Dry Grassland:** `#7D8458`
- **High-Altitude Gondor Sky:** `#87A8C4`
- **Mordor Storm-Front Haze (Siege):** `#39383E`

### Scale, Proportions & Elevation Notes
- **Canonical & Film In-Universe Scale:**
  - Plain of Pelennor to Citadel terrace (Tier 7): **700 ft (~213 m)**.
  - Tower of Ecthelion (White Tower): **300 ft (~91 m / 50 fathoms)** above the Citadel terrace.
  - Total vertical height (plain to summit banner): **1,000 ft (~305 m)**.
  - Base diameter across Tier 1: **~3,960 ft (~1,200 m / 0.75 miles)**.
  - Great Gate doors (full-scale film set): **25–30 ft (~8–9 m)** tall.
  - White Tree of Gondor (full-scale film prop): **15–20 ft (~4.5–6 m)** tall.
  - Rammas Echor (lore perimeter): ~30 miles (10 leagues) enclosing the Pelennor (compressed visually in film to a sweeping midground defense wall).
- **Wētā Bigature Proportions:** Master shooting bigature built at **1:72 scale**, measuring **~23 ft (~7 m) tall** and **~21–22 ft (~6.5 m) wide**, containing over 1,000 hand-textured buildings; hero close-up wall/street sections built at **1:4 scale**.
- **WebGPU World-Space Guideline:** Keep the 1:3.5 to 1:4 height-to-base-width pyramid ratio (e.g., `305 m` tall × `1,150 m` wide) with aggressive upward taper so the keel prow reads cleanly from 3–10 km away.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Hero Dawn / Hope Mood:** Crisp low-angle eastern sunlight (`elevation 16°–24°`, warm `#FFF1D6` key) striking the eastern white tiers while throwing deep cool-blue shadows (`#4D6278`) across the western cliff folds. Subtle aerial perspective blue haze over Pelennor.
- **Siege of Gondor Mood:** Overcast volcanic ash-cloud canopy rolling in from the east (`#2F3036` zenith), breaking only along the western horizon behind Mindolluin; warm orange torch/brazier/trebuchet firelights (`#FF7A29`) flickering along the seven rampart rings.

### Film / TV Visual Design Provenance
- **Concept Designers:** Alan Lee & John Howe (blending Mont-Saint-Michel verticality with Byzantine/Romanesque defensive masonry).
- **Physical Realization:** Wētā Workshop "bigature" unit (coined by Christy Hennah) built the 1:72 master model and 1:4 hero facades; full-scale Great Gate (both intact and Grond-shattered versions) and Citadel courtyard built at Dry Creek Quarry / Wellington studios.

### Iconic Camera Sightlines
1. **Gandalf's Approach Across Pelennor (Hero Reveal):** Low tracking camera (`35 mm` lens) skimming golden-green Pelennor grass, looking northwest up the full 1,000-ft white pyramid rising out of Mindolluin's dark flank.
2. **Keel Prow Overlook (Denethor's Sightline):** High telephoto (`85–135 mm`) from the tip of the Citadel stone prow looking dead east across the Pelennor causeway to the smoke of Osgiliath and the red horizon of Mordor beyond the Ephel Dúath.
3. **Aerial Spiral Ascent:** Sweeping helicopter/drone dolly climbing from the Great Gate, curving around the 7 crowded concentric street rings up to the White Tree courtyard and Tower of Ecthelion (`28–40 mm`).
4. **Gatehouse Siege Low-Angle:** Ground-level `24 mm` wide shot looking straight up the sheer vertical drop of the keel pier towering 700 ft overhead above the iron-bound Great Gate.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** White Tree of Gondor (gnarled bleached bark, withered & blooming variants) in stone basin; Great Gate double doors with White Tree/Seven Stars ironwork; Citadel Hall of the Kings doorway; Gondorian counterweight trebuchets; Grond siege ram (for siege variant).
- **Procedural / Instanced WebGPU Kits:** Concentric tiered curved bastion wall modules (with crenelations & arrow slits); 6–8 modular medieval-Byzantine white stone townhomes & domes for GPU instancing across Tiers 1–6; arched aqueducts/buttress ramps; Gondorian black-and-silver White Tree banners; stone fire-braziers.

### Verified Public Reference URLs
- [Minas Tirith — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Minas_Tirith)
- [Minas Tirith — Wikipedia (Architecture & Dimensions)](https://en.wikipedia.org/wiki/Minas_Tirith)
- [Minas Tirith Environment Collectible — Wētā Workshop](https://www.wetanz.com/us/minas-tirith)
- [Wētā Workshop Bigatures Archive](https://lynbaileyreflectivejournal.wordpress.com/2012/11/20/weta-workshop-on-the-lord-of-the-rings-take-2/)

---

## 2. Osgiliath (LOTR: *The Two Towers* & *The Return of the King*)

### Overview & Visual Identity
The ancient twin-bank capital of Gondor, bisected by the broad, swiftly flowing **Great River Anduin** between Minas Tirith (west) and Minas Morgul (east). By the War of the Ring, Osgiliath is a haunted, war-shattered skeleton of fallen imperial grandeur—a dense urban canyon of cracked marble colonnades, collapsed domes, broken arched river bridges, and rubble-choked waterfront quays.

### Architectural Silhouette & Massing Grammar
- **Dual-Bank Symmetry:** Two dense urban districts (West Osgiliath facing the Pelennor causeway; East Osgiliath facing Ithilien) stepping down to fortified stone river embankments and landing wharves.
- **Great Arched Stone Bridges:** Monumental multi-span Romanesque/Byzantine masonry bridges spanning the Anduin, now severed in the center with jagged masonry stumps jutting over dark water.
- **Ruins of the Dome of Stars:** Formerly crowning the great central bridge/citadel (built by Isildur and Anárion to house the master *palantír*), depicted as a colossal shattered ribbed masonry rotunda with jagged stone arches open to the sky.
- **Gondorian Canal & Street Canyons:** Narrow, rubble-strewn stone thoroughfares flanked by tall gutted basilicas, fluted pilaster facades, sunken cisterns, and fortified stone barricades.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Weathered Marble & Ashlar | Ash-stained pale grey-beige Gondorian limestone & marble | `0.78–0.92` | `0.0` | Heavy blast scoring, chipped edges, dark moss near waterline |
| Exposed Rubble & Mortar | Crushed pale plaster, broken brick cores, dusty gravel piles | `0.90–0.98` | `0.0` | High-frequency normal/bump detail for street debris |
| River Anduin Water | Deep turbid slate-green/grey flowing river | `0.08–0.22` | `0.0` | Fast directional flow map, foam streaks around broken bridge piers |
| Charred Timber & Scaffolds | Splintered wooden gangways, Gondorian archery barricades | `0.85–0.95` | `0.0` | Wet soot darkening along edges |
| Iron Grates & Portcullises | Corroded dark wrought iron sewer gates & lantern brackets | `0.62–0.78` | `0.70` | Rust patina `#5C3824` in crevices |

### Color Palette (Hex Codes)
- **Weathered Ash Stone:** `#B7B3A8`
- **Scorched Ruin Shadow:** `#5E5D58`
- **River Anduin Deep Water:** `#2E3D42`
- **River Mist & Battle Smoke:** `#899296`
- **Wet Moss / Damp Quay:** `#4A543E`
- **Overcast Ash Sky:** `#6E7880`
- **Torch & Braziers Accent:** `#E87C2F`

### Scale, Proportions & Elevation Notes
- **In-Universe Scale:** River Anduin width at Osgiliath ~`180–250 m`; principal bridge deck elevated ~`18–25 m` above water; ruined domes and cathedral towers rising `45–75 m` above the embankments; causeway running ~`12–15 miles` west to Minas Tirith (visually compressed in film so Minas Tirith is dimly visible across the plain on a clear day).
- **Wētā Bigature Proportions:** Built in two dedicated scales: a **1:50 scale** establishing miniature layered and shot through heavy atmospheric smoke for deep wide aerials, and a **1:10 scale** high-detail extension miniature backing live-action strips (used for practical destruction shots, such as a concrete boulder smashing a domed tower).

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Desaturated Overcast War-Zone:** Cold, low-saturation steel-grey diffuse sky (`#7B868F`) with minimal direct sun; heavy volumetric ground fog and drifting battle smoke catching occasional shafts of pale silver daylight.
- **Night Assault (Orc Crossing):** Deep blue-slate moonlight (`#243242`) punctured by orange flaming arrows, wooden raft torches, and distant red lightning from Mordor on the eastern horizon.

### Film / TV Visual Design Provenance
- **Concept Designers:** Alan Lee & John Howe (Byzantine domes, classical aqueducts, Gothic cathedral rib-vaulting reduced to Stalingrad/Monte Cassino-like wartime skeletons).
- **Physical Realization:** Wētā Workshop 1:50 and 1:10 miniatures seamlessly matted behind foreground studio rubble sets and water tanks in Wellington.

### Iconic Camera Sightlines
1. **Anduin River Axis (Establishing Wide):** Elevated `35 mm` shot down the center of the Anduin framing both crumbling stone embankments, the jagged severed stubs of the Great Bridge, and the broken skeleton of the Dome of Stars.
2. **Tower Bell-Arch Overlook (Faramir / Fell Beast Shot):** Framing through a cracked Gothic lancet archway looking out across misty domed rooftops as shadows sweep overhead (`50 mm`).
3. **Pelennor Causeway Retreat:** Low telephoto (`100 mm`) looking west down the straight flagstone causeway from Osgiliath's western gate across flat mist-cloaked fields toward the bright white triangle of Minas Tirith in the distance.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Ruined Dome of Stars (half-collapsed ribbed cupola + circular colonnade); severed Great Bridge central pier with broken arch voussoirs; Orc river assault rafts; weathered Gondorian stone statues (headless/chipped).
- **Procedural / Instanced WebGPU Kits:** Modular ruined colonnade arches (intact, cracked, collapsed); stepped stone quay seawalls with mooring rings; scattered ashlar rubble heaps; timber defensive palisades & Gondorian spear racks; drifting smoke/fog volume cards.

### Verified Public Reference URLs
- [Osgiliath — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Osgiliath)
- [Dome of Stars — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Dome_of_Stars)
- [Dome of Stars — Encyclopedia of Arda](https://www.encyclopedia-of-arda.com/d/domeofstars.php)
- [Wētā Workshop Osgiliath 1:50 & 1:10 Bigatures Breakdown](https://lynbaileyreflectivejournal.wordpress.com/2012/11/20/weta-workshop-on-the-lord-of-the-rings-take-2/)

---

## 3. Pelargir (*The Rings of Power* S2 + Tolkien / Gondor Lore)

### Overview & Visual Identity
The ancient Númenórean colonial port at the mouth/estuary of the **Great River Anduin** (founded by the Faithful in the Second Age; later Gondor's principal naval haven). Inspired by Tolkien's famous description of Pelargir as *"a dream of Old Gondor"* akin to **Venice**, *The Rings of Power* Season 2 renders Pelargir as a faded, overgrown maritime colony in slow decline—monumental classical white-stone aqueducts, terraced arches, and grand dockside colonnades half-reclaimed by estuary mud, wild vines, and makeshift refugee timber stalls.

### Architectural Silhouette & Massing Grammar
- **Multi-Tiered Colonial Masonry:** Tall, broad classical facades, double-tiered stone aqueducts carrying water across plazas, and stepped stone terraces creating strong vertical "chronological depth" where ancient imperial engineering towers over humble refugee dwellings.
- **Dry-Docked Hulks & Canal Infrastructure:** Receding water channels, stone jetties, arched boathouses with broad saddled roofs, and massive weathered timber ship hulls stranded or dry-docked along muddy banks and repurposed as shelters/workshops.
- **Overgrown Colonnades:** Classical Númenórean round arches and heavy square piers draped in hanging ivy, moss, patched canvas awnings, and rough wooden scaffolding.
- **Estuary Horizon:** Wide tidal river delta with marshy reeds, stone seawall breakwaters, and distant rugged coastal hills (shot in Tenerife's dramatic terrain).

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Weathered Colonial Limestone | Sun-bleached pale warm-white/grey stone blocks | `0.78–0.90` | `0.0` | Heavy damp staining at tidal base, moss & lichen patches |
| Aqueduct Masonry | Heavy cut ashlar arches with mineral drip trails | `0.75–0.88` | `0.0` | Wet specular channels (`roughness 0.25`) inside active water troughs |
| Dry-Docked Ship Timbers | Salt-bleached silver-grey oak ribs & weathered hull planking | `0.84–0.94` | `0.0` | Flaking ancient blue/gold Númenórean paint remnants |
| Refugee Patchwork | Sun-faded linen awnings, rough-hewn timber stalls, woven reeds | `0.88–0.96` | `0.0` | Adds warm terracotta/ochre lived-in contrast |
| Estuary Mud & Marsh | Dark wet tidal silt, gravel shoals, brackish water | `0.22–0.55` | `0.0` | High wetness sheen along waterlines |

### Color Palette (Hex Codes)
- **Weathered Númenórean Stone:** `#D2CBBF`
- **Damp Mossy Crevice:** `#5D6652`
- **Tidal Estuary Silt:** `#4E473D`
- **Brackish Anduin Estuary Water:** `#495E5E`
- **Bleached Ship Hull Timber:** `#8A7E6E`
- **Refugee Canvas / Terracotta Accent:** `#B57C56`
- **Coastal Overcast Warm Mist:** `#BFC8CC`

### Scale, Proportions & Elevation Notes
- **In-Universe Scale:** Multi-tiered aqueduct bridges rising `15–28 m` above main harbor plazas; colonnade piers `6–10 m` high; stranded Númenórean galley/caravel hulls `28–40 m` long; wide tidal estuary channels `100–300 m` across opening to the Bay of Belfalas.
- **Production Scale:** Extensive in-camera practical multi-level stone street, aqueduct, and market sets constructed at Shepperton Studios (UK) and integrated with dramatic coastal/volcanic mountain plates shot in **Tenerife (Canary Islands)**.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Humid Coastal Golden-Overcast:** Diffused maritime sunlight (`elevation 28°–38°`, warm pale `#F5E9D3` filtered through sea haze), damp atmospheric fog rising off estuary mudflats, soft ambient occlusion emphasizing mossy stone recesses and hanging foliage.
- **Tonal Shift (RoP S2):** Deliberately grittier, cooler, and more weathered than Season 1's pristine golden Númenor—signaling an outpost abandoned to time before Kemen's imperial re-occupation.

### Film / TV Visual Design Provenance
- **Production Designers:** Season 2 led by **Kristian Milsted** (with set decorator Tina Jones), evolving the foundational Númenórean architectural blueprint created in Season 1 by **Ramsey Avery**.
- **Design Philosophy:** "Antique-meets-medieval synthesis"—showing how high-craft Númenórean water-management infrastructure (aqueducts, locks, stone wharves) degrades into pragmatic refugee survivalism, visually bridging Second Age Armenelos and Third Age Osgiliath/Minas Tirith.

### Iconic Camera Sightlines
1. **Estuary Approach through Dry-Docked Hulks:** Low `35 mm` wide shot along the muddy shoreline with the ribbed wooden skeleton of a stranded Númenórean ship in foreground framing the crumbling white colonnades and multi-tiered stone aqueduct behind.
2. **Aqueduct Courtyard Vertical Tilt:** Ground-level `28 mm` upward tilt from the busy refugee market and public water basin up across stacked classical stone arches draped in ivy against rugged coastal cliffs.
3. **Harbor Pier Arrival (Númenórean Re-Occupation):** Long `75 mm` shot along a weathered stone breakwater looking out across misty Anduin estuary waters as crisp white-sailed imperial vessels emerge through coastal fog.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Dry-docked/beached Númenórean wooden ship hulk (exposed ribs & figurehead); multi-arch classical water-control aqueduct bridge & sluice gate (the water infrastructure Isildur repairs); crumbling Númenórean heraldic stone reliefs (sea-star / wave crests).
- **Procedural / Instanced WebGPU Kits:** Weathered classical colonnade bay modules (overgrown/intact variants); arched boathouses with saddled roofs; stone jetty & mooring bollard segments; makeshift timber refugee stalls & hanging linen tarps; estuary reed/marsh clusters & hanging ivy splines.

### Verified Public Reference URLs
- [Pelargir — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Pelargir)
- [Pelargir — Rings of Power World Guide](https://ringsofpowerworld.com/places/pelargir)
- [British Film Designers Guild — *The Rings of Power* Season 2 Production Design Dossier (PDF)](https://awards.britishfilmdesigners.com/wp-content/uploads/2024/11/Rings-of-Power-S2_BFDG-d4d0c9877cd153beeb570580fe029770.pdf)
- [Dezeen — Ramsey Avery *Rings of Power* Architecture Interview](https://www.dezeen.com/2022/09/16/rings-of-power-amazon-production-set-design-architecture-interview/)

---

## 4. Minas Morgul & Cirith Ungol (LOTR: *The Return of the King*)

### Overview & Visual Identity
Two interconnected strongholds guarding the western pass through the jagged **Ephel Dúath** (Mountains of Shadow) into Mordor:
- **Minas Morgul** (formerly *Minas Ithil*, Tower of the Rising Moon): Isildur's once-radiant white sister-city to Minas Tirith, seized by the Nazgûl and twisted into a silent, nightmarish "Dead City" radiating sickly pale-green spectral corpse-light at the throat of the **Morgul Vale**.
- **Cirith Ungol** ("Cleft of the Spider"): The perilous **Secret Stair** carved straight up sheer black mountain fangs beside Minas Morgul, climbing through Shelob's Lair to the grim, dark Gondorian-turned-Orc **Tower of Cirith Ungol** wedged into the upper pass.

### Architectural Silhouette & Massing Grammar
- **Minas Morgul Fluted Dead-City Spires:** Retains concentric Gondorian rings and wedge-like bastions, but distorted into spiraling, fluted, knife-edged vertical ribs that converge on a hollow, jagged crown-tower topped by a rusted iron eyrie with spiked perches for the Nazgûl's Fell Beasts.
- **Morgul Vale Bridge & Causeway:** A long, narrow white-green stone bridge spanning a toxic misty stream, flanked by rows of grotesque, weeping/twisted stone sentinel statues leading directly to the jagged arched main gate.
- **Ephel Dúath Fangs & Secret Stair:** Razor-sharp, vertical black basalt mountain crags framing the valley like broken teeth; a vertigo-inducing hairline staircase chiseled into the sheer rock cliff face rising steeply beside the glowing city.
- **Tower of Cirith Ungol:** Stark, brutalist stacked black-stone Gondorian watchtower built against a sheer vertical cliff wall—three stepped dark masonry tiers encrusted with crooked Orcish timber balconies, iron cages, torn black banners, and guarded at its outer archway by the **Two Watchers** (malevolent multi-headed seated stone statues).

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Morgul Luminous Stone | Corrupted pale jade-white fluted marble with subsurface/emissive glow | `0.55–0.72` | `0.0` | Emissive pale sickly green (`#94FF9E`, intensity `0.6–1.4`) leaking from windows, cracks & moat |
| Defiled Iron Spikes | Jagged rusted Mordor iron fences, rings & Fell Beast perches | `0.58–0.75` | `0.80` | Welded chaotically over graceful ancient stonework |
| Ephel Dúath Basalt | Wet jagged obsidian-grey fractured volcanic rock | `0.75–0.92` | `0.0` | Sharp cliff ridges catching pale green rim-light from below |
| Dead Vale Meadows | Pale ghost-white luminescent toxic flowers & withered grass | `0.82–0.95` | `0.0` | Faint cool-green emissive pollen/mist sheen |
| Cirith Ungol Masonry & Orc Add-ons | Grim dark grey-black stone + rotting timber beams & leather lashings | `0.82–0.96` | `0.15` | High contrast between tight Gondorian blocks and ramshackle Orc carpentry |

### Color Palette (Hex Codes)
- **Spectral Corpse-Light Emissive:** `#8EFF9B`
- **Minas Morgul Pale Jade Stone:** `#7D9B84`
- **Morgul Vale Toxic Mist:** `#3A5447`
- **Ephel Dúath Basalt Crags:** `#1B1E22`
- **Rusted Mordor Iron / Spikes:** `#3B2C26`
- **Cirith Ungol Grim Stone:** `#2E3135`
- **Beacon Beam Core (Witch-king Summons):** `#D9FFE0`

### Scale, Proportions & Elevation Notes
- **Minas Morgul:** Central citadel tower ~`220–280 m` tall nestled inside a narrow high-walled canyon shelf (`~350–450 m` wide); causeway bridge `~120 m` long; flanking Ephel Dúath peaks towering `800–1,200 m` vertically above the valley floor.
- **Secret Stair & Cirith Ungol:** Narrow rock-cut stair width `1.2–2.0 m` climbing hundreds of vertical meters; Tower of Cirith Ungol ~`70–95 m` tall pressed tight into the cleft above the `3,000+ ft` pass overlooking Gorgoroth.
- **Wētā Bigature Proportions:** Large-scale physical bigatures built for both Minas Morgul (wired internally with practical spectral green lighting and specialized luminescent paint layers, with grotesque causeway sentinels sculpted by Gary Hunt) and the Tower of Cirith Ungol (crafted with intricate Gondorian-plus-Orcish layering).

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Eternal Twilight Corpse-Light:** Almost zero natural sunlight; deep indigo-black night/dusk sky (`#0E1419`) lit exclusively from *below and within* by Minas Morgul's sickly green emissive glow (`#7CFF90`), creating dramatic upward under-lighting on the Ephel Dúath cliffs and volumetric poison-green valley fog.
- **Signal Beam Event:** Vertical volumetric green-white plasma-light beam erupting skyward from the central tower summit, casting stark radial shadows across the Secret Stair and Morgul Vale.
- **Cirith Ungol:** Cold steel-blue shadow lighting on the western approach transitioning into ominous distant orange-red glow from Gorgoroth/Mount Doom visible over the eastern battlements.

### Film / TV Visual Design Provenance
- **Concept Designers:** John Howe (primary architectural designer for Minas Morgul's spiraling nightmare silhouette and twisted Gondorian-to-Nazgûl defilement) & Alan Lee (Ephel Dúath clefts and Cirith Ungol).
- **Physical Realization:** Wētā Workshop bigatures (sculptors including Gary Hunt, Leonard Ellis, David Tremont) combining practical internal LED/fluorescent green lighting with digital mist and Orc army passes.

### Iconic Camera Sightlines
1. **Morgul Vale Bridge Look-In (Frodo's Approach):** Low `32 mm` symmetrical shot down the sentinel-lined bridge looking straight through swirling green mist at the luminous fluted concentric spires of Minas Morgul.
2. **Secret Stair Vertigo (Signal Beam Eruption):** High-angle `24 mm` Dutch/vertical cliffside framing looking down past Frodo, Sam, and Gollum clinging to the hairline rock stair as Minas Morgul glows far below and erupts in a sky-piercing green beacon.
3. **Tower of Cirith Ungol Approach:** Low dramatic `35 mm` upward view from the rocky cleft below the Two Watchers gate, emphasizing the black Gondorian fortress wedged impossibly between jagged Ephel Dúath fangs.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Minas Morgul central fluted crown-spire with Fell Beast iron eyrie; grotesque weeping stone bridge sentinels (Gary Hunt style); Two Watchers multi-headed gate statues (Cirith Ungol); Nazgûl gatehouse arch with spiked portcullis.
- **Procedural / Instanced WebGPU Kits:** Fluted spiral bastion wall segments with glowing emissive window slits; jagged rusted iron spike clusters & Orc siege tents; modular sheer black cliff ledges & narrow rock-cut stair splines; crooked Orc timber balconies & tattered black banners; volumetric pale-green fog & dead-meadow flower cards.

### Verified Public Reference URLs
- [Minas Morgul — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Minas_Morgul)
- [Cirith Ungol — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Cirith_Ungol)
- [Minas Morgul Environment Collectible — Wētā Workshop](https://www.wetanz.com/us/minas-morgul)
- [Tower of Cirith Ungol Limited Edition Environment — Wētā Workshop](https://www.wetanz.com/us/cirith-ungol-limited-edition)

---

## 5. The Black Gate (Morannon) & Dagorlad (LOTR: *The Two Towers* & *The Return of the King*)

### Overview & Visual Identity
The colossal, brutalist iron-and-obsidian fortress barrier sealing **Cirith Gorgor**—the narrow northern mountain pass between the **Ephel Dúath** (west) and **Ered Lithui** (Ash Mountains, east). Beyond its spikes stretches the bleak, wind-scoured volcanic gravel plain of **Dagorlad** (the Battle Plain), scarred by slag mounds and bleeding north into the ash-choked Dead Marshes.

### Architectural Silhouette & Massing Grammar
- **Twin Towers of the Teeth (Carchost & Narchost):** Two towering, razor-edged dark stone watchtowers originally built by Gondor to watch Mordor, later seized and spiked with Mordor's jagged iron crowns, anchoring the eastern and western rocky walls of the defile.
- **Massive Iron-Studded Double Doors:** Monumental twin iron-and-obsidian gates spanning the central chasm—brutalist hammered iron plates studded with giant vertical pikes, serrated sawtooth crests, riveted cross-beams, and colossal chain winches hauled open by Mountain Trolls.
- **Curtain Wall & Volcanic Crags:** Thick sloped dark stone ramparts bristling with jagged metal teeth, fused directly into raw, razor-sharp black basalt cliffs that pinch the valley floor into a lethal chokepoint.
- **Dagorlad Approach & Slag Hills:** Barren, undulating mounds of dark volcanic scree, bleached battle debris, and sparse dead scrub facing the gate (site of Aragorn's final stand on two raised slag knolls).

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Gate Forged Iron Plates | Hammered, soot-blackened wrought iron with bolted seams & spikes | `0.48–0.66` | `0.85–0.92` | Sharp specular edge highlights on riveted ridges & giant chains |
| Obsidian & Basalt Masonry | Rough-hewn dark volcanic stone blocks of Carchost/Narchost | `0.80–0.94` | `0.05` | Jagged angular facets, soot accumulation |
| Cirith Gorgor Cliffs | Fractured black-brown volcanic scoria & shale talus | `0.88–0.97` | `0.0` | Dry dusty scree slopes matching Mt. Ruapehu volcanic desert |
| Dagorlad Ash & Marshes | Dark grey ash plains, crusted mudflats, stagnant dark pools | `0.35–0.90` | `0.0` | Contrast dry dusty gravel against reflective marsh puddles |

### Color Palette (Hex Codes)
- **Morannon Forged Iron:** `#1E1F22`
- **Basalt Cliff & Towers of the Teeth:** `#2D2C30`
- **Dagorlad Volcanic Scree / Ash:** `#585552`
- **Rusted Chain & Spike Accent:** `#4A3329`
- **Oppressive Ash-Cloud Sky:** `#62656A`
- **Distant Mordor Red Horizon Glow:** `#9E361C`
- **Ash Marsh Stagnant Water:** `#3B4240`

### Scale, Proportions & Elevation Notes
- **In-Universe Film Scale:** Iron double doors towering ~`25–35 m` (`80–115 ft`) tall and `~40–50 m` wide across the central span (dwarfing both horsemen and `4.5 m` Mountain Trolls); Towers of the Teeth (Carchost & Narchost) rising `80–120 m` atop rocky shoulders; surrounding Cirith Gorgor crags rising `300–600 m`.
- **Wētā Collectible / Miniature Proportions:** Wētā Workshop physical bigatures drove wide establishing plates; Wētā's reference environment sculpt (digitally sculpted by Charlotte Key) spans a wide `2.5:1` horizontal-to-vertical framing (`37.8 cm W × 15.1 cm H × 24.0 cm D`), emphasizing the crushing horizontal barricade across the valley.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Bleak Volcanic Overcast:** Harsh, desaturated cold grey daylight (`#7B7E82` ambient) with blowing dust/ash motes, low wind-driven ground mist, and a bruised crimson-orange atmospheric back-glow bleeding through the gap of Cirith Gorgor from Gorgoroth and Mount Doom behind the gate.
- **High-Contrast Edge Lighting:** Subtle rim speculars on the wet/burnished iron ridges of the Morannon so the black-on-black architecture separates cleanly from the black cliffs behind it.

### Film / TV Visual Design Provenance
- **Concept & Miniature Design:** Wētā Workshop brutalist hammered-iron aesthetic (John Howe / Alan Lee / Richard Taylor), blending ancient Gondorian watchtower geometry (Carchost & Narchost) with cruel industrial Mordor ironwork.
- **Filming Locations:** Central North Island volcanic desert of New Zealand—specifically **Tukino Access Road / Tukino Skifield** off the **Desert Road (SH1)** on the eastern flank of Mount Ruapehu (plus Red Rocks in Wellington for Frodo & Sam's scree hideout).

### Iconic Camera Sightlines
1. **Frodo & Sam's Cliffside Overlook (TTT):** Elevated `50 mm` shot from jagged red-black scree ledges looking down into the chasm as Easterling columns march through the slowly parting iron teeth of the Morannon.
2. **Parley Before the Gate (ROTK Hero Low-Angle):** Dramatic `24 mm` ground-level wide shot behind mounted heroes looking dead-on at the colossal iron double doors creaking open, flanked by Carchost and Narchost with Barad-dûr's Eye glowing faintly in the distant red gap.
3. **Dagorlad Encircling Wide (Aerial):** High `35 mm` wide establishing shot looking south across the ash plain as the tiny ring of Gondor/Rohan warriors stands atop twin slag mounds surrounded by ten thousand Orcs beneath the towering Black Gate.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Morannon twin spiked iron gate leaves (animated pivot geometry); colossal iron winch wheels & heavy anchor chains; Towers of the Teeth (Carchost & Narchost) with spiked iron crowns; Mouth of Sauron gate threshold.
- **Procedural / Instanced WebGPU Kits:** Jagged iron-toothed parapet wall sections; volcanic scree/basalt boulder clusters; Dagorlad slag mounds & broken battlefield debris; wind-blown ash particle emitter & ground dust ribbons.

### Verified Public Reference URLs
- [Black Gate — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Black_Gate)
- [Black Gate (Film Universe) — Middle-earth Cinematic Universe Wiki](https://the-middle-earth-cinematic-universe.fandom.com/wiki/Black_Gate)
- [The Black Gate Miniature Environment — Wētā Workshop](https://www.wetanz.com/us/the-black-gate)
- [Tukino / Desert Road Filming Location — New Zealand Film Map](https://newzealandfilmmap.com/locations/tukino-gates-of-mordor/)

---

## 6. Mount Doom (Orodruin) & Gorgoroth (LOTR + *The Rings of Power* S1 Eruption)

### Overview & Visual Identity
The volcanic heart of Mordor—**Orodruin** (*Mountain of Blazing Fire* / *Amon Amarth*), rising in stark isolation from the barren black slag plateau of **Gorgoroth**. In *The Rings of Power* Season 1 (Episodes 6–7), we witness its catastrophic birth via a phreatomagmatic steam eruption triggered by flooding its magma chamber; in *The Lord of the Rings*, it stands as a brooding, ash-belching stratovolcano pierced on its eastern flank by **Sammath Naur** (the Chambers of Fire) where the One Ring was forged and unmade.

### Architectural & Geological Silhouette
- **Jagged Stratovolcano Profile:** Modeled closely on New Zealand's active **Mount Ngauruhoe**—a sweeping, deeply furrowed dark-ash shoulder base rising roughly two-thirds of the mountain's height, crowned by a steep, serrated, truncated summit cone (`~30°–35°` slope angle) with a ragged blown-out caldera rim.
- **Sammath Naur Fissure & Sauron's Road:** A dark, carved rock-cut causeway spiraling up the lower eastern flank from the plains of Gorgoroth toward a tall, narrow, vertical archway/fissure cut directly into the volcanic rock wall (`Sammath Naur`), opening onto an overhanging stone tongue above the churning magma pit of the **Cracks of Doom**.
- **Glowing Magma Veins & Plume:** Thin, branching incandescent lava fissures threading down the upper black scoria slopes—never cartoon rivers of red paint, but crusted black pahoehoe/a'a rock cracking open to expose white-orange magma cores beneath a colossal, boiling anvil-shaped pyroclastic ash plume.
- **Plateau of Gorgoroth:** Vast, flat-to-undulating volcanic waste littered with fractured obsidian ridges, fumarole vents, ash dunes, Orc encampments, and straight black military causeways linking Mount Doom to Barad-dûr.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Volcanic Cone Scoria | Pitch-black & charcoal pulverized ash, cinder & jagged basalt | `0.88–0.98` | `0.0` | Fine rill erosion gullies running radially down the cone |
| Crusted Magma Channels | Cooled dark obsidian crust (`#141111`) splitting into glowing fissures | `0.45–0.80` | `0.0` | Blackbody emissive ramp: `#7A1405` → `#E84C0E` → `#FFB732` → `#FFF2B2` |
| Sammath Naur Rock Interior | Heat-blistered black basalt cavern & carved stone pier | `0.72–0.88` | `0.0` | Strong orange-gold underside bounce light from magma chasm below |
| Pyroclastic Ash Cloud | Dense volumetric billow plumes with internal volcanic lightning | N/A (Volumetric) | N/A | Heavy opacity, deep soot grey `#1E1D20` under-lit crimson `#B82E0F` |
| Gorgoroth Slag Floor | Cracked black ash flats, sharp obsidian shards, sulfur vents | `0.85–0.96` | `0.0` | Subtle muted ochre sulfur staining `#6E6338` near steam fissures |

### Color Palette (Hex Codes)
- **Volcanic Basalt / Scoria Cone:** `#19181B`
- **Gorgoroth Ash Slag Plain:** `#2E2C30`
- **Magma Fissure Core (Hot):** `#FF8C1A`
- **Magma Crust Edge (Deep Red):** `#9E1F09`
- **Incandescent Lava Center (Bloom):** `#FFE38C`
- **Pyroclastic Plume Shadow:** `#232026`
- **Eruption Sky / SkyPanel Crimson (RoP S1):** `#A62C14`

### Scale, Proportions & Elevation Notes
- **Canonical Lore & Film Scale:**
  - Total height above the Plateau of Gorgoroth: **~4,500 ft (~1,370 m)** (per Tolkien & Fonstad's *Atlas of Middle-earth*).
  - Broad lower volcanic shoulders: **~3,000 ft (~915 m)** high.
  - Steep upper central volcanic cone: **~1,500 ft (~455 m)** above the shoulders.
  - Base diameter: **~6–8 miles (~10–13 km)** across the Gorgoroth plain.
  - Distance to Barad-dûr: ~`30 miles` northeast in lore (compressed dramatically in cinematic sightlines so both mountain and Dark Tower share the same frame across Gorgoroth).
- **WebGPU World-Space Guideline:** Preserve the iconic `1 : 4.5` cone height-to-base ratio with deeply grooved radial ridges and a towering volumetric ash column extending `2–3×` the mountain's height into the stratosphere.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **LOTR Gorgoroth Mood (Brooding Smolder):** Zero blue sky; thick low ash ceiling (`#242126`) blocking sunlight, casting flat charcoal ambient fill while Mount Doom's caldera and thin lava veins act as localized warm orange-red emissive point/area lights illuminating the undersides of overhanging smoke clouds.
- **RoP S1 Eruption Mood ("The Tech Bubble" Inferno):** Inspired directly by cinematographer Alex Disenhof's ARRI SkyPanel muslin rig—pulsing, omnidirectional deep crimson-amber backlight (`#C93412` / `#FF6E1A`), dense falling glowing cinders, supersonic shockwave distortion rings, and choking rolling pyroclastic surge walls transitioning gradually through heavy tobacco-brown haze as distance increases.

### Film / TV Visual Design Provenance
- **LOTR Films:** Visual template & aerial plates based on **Mount Ngauruhoe** in New Zealand's Tongariro National Park; Wētā Workshop physical bigatures and Wētā Digital fluid/lava/ash simulations for the caldera, Sammath Naur interior, and final collapse.
- **The Rings of Power S1 (Episodes 6–7):** VFX Supervisor Jason Smith & Producer Ron Ames grounded the eruption in real phreatomagmatic volcanology: **Rising Sun Pictures (RSP)** executed the 50-shot village destruction sequence (shockwave → lava bombs → high-speed pyroclastic cloud); **DNEG** built massive full-CG Gorgoroth ash-wasteland extensions; cinematographer Alex Disenhof used an immersive 360° ARRI SkyPanel LED muslin "tech bubble" on soundstage.

### Iconic Camera Sightlines
1. **Gorgoroth Crossing (Frodo & Sam Wide):** Low `35 mm` wide shot across endless fractured black slag ridges with the colossal symmetrical black cone of Orodruin dead-center on the horizon, trailing a sweeping plume of black ash and faint glowing summit vents.
2. **Sammath Naur Interior Catwalk:** Dramatic `28 mm` perspective looking along the narrow stone tongue suspended over a glowing subterranean magma abyss, with jagged volcanic stalactites backlit by blinding orange-yellow lava (`HDR bloom`).
3. **RoP S1 Pyroclastic Surge (Galadriel Inferno):** Eye-level `50 mm` shot bathed in pulsing volcanic crimson light as a towering wall of glowing ash and tumbling lava bombs sweeps across burning wooden roofs.
4. **Caldera Rim Collapse (Eagles Rescue):** High aerial `24 mm` sweeping shot around the erupting summit as fresh bright-orange magma fountains burst through the black crust against a bruised volcanic lightning sky.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Mount Doom hero terrain mesh (radial erosion heightmap + crater rim + Sammath Naur tunnel portal); Sammath Naur overhanging stone causeway tongue; volcanic lava-bomb debris craters.
- **Procedural / Instanced WebGPU Kits:** Crusted lava fissure shader (animated UV flow + blackbody emission threshold); volumetric raymarched/billboard pyroclastic ash plume with volcanic lightning flashes; falling ember & drifting ash GPU particle system; Gorgoroth jagged basalt ridge & obsidian boulder instances; Sauron's black-stone causeway slabs.

### Verified Public Reference URLs
- [Mount Doom — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Mount_Doom)
- [Mount Doom — Encyclopedia of Arda](https://www.encyclopedia-of-arda.com/m/mountdoom.html)
- [Mount Ngauruhoe (Mount Doom Filming Location) — New Zealand Film Map](https://newzealandfilmmap.com/locations/ngauruhoe-mount-doom/)
- [Rising Sun Pictures — *The Rings of Power* Eruption VFX Breakdown](https://www.rsp.com.au/our-work/filmography/the-lord-of-the-rings-the-rings-of-power/)
- [TVBEurope — Behind the Scenes of Mount Doom's Eruption (*Rings of Power*)](https://www.tvbeurope.com/production-post/watch-behind-the-scenes-of-mount-dooms-eruption-in-the-rings-of-power)
- [80.lv — DNEG Mordor Environment VFX Breakdown](https://80.lv/articles/dneg-released-a-vfx-breakdown-for-season-3-of-the-lord-of-the-rings-the-rings-of-power)

---

## 7. Barad-dûr (LOTR Trilogy)

### Overview & Visual Identity
The Dark Tower of Sauron—an impossibly colossal obsidian-and-iron citadel rising from a jagged volcanic mountain spur on the northern edge of the **Plateau of Gorgoroth**. Rather than reading as a human-scale castle, Barad-dûr functions visually as a *man-made black mountain*—an oppressive, asymmetrical pile of Gothic-industrial iron buttresses, sheer basalt cliffs, endless spiked battlements, and sky-piercing pinnacles culminating in the twin-horned obsidian crown framing the burning **Lidless Eye of Sauron**.

### Architectural Silhouette & Massing Grammar
- **Fused Mountain-Spur Base:** The lower third merges organically into jagged, fractured black volcanic rock spurs pierced by cavernous iron gates, layered defense rings, and a colossal fortified stone-and-iron viaduct bridge reaching southwest across lava chasms toward Sauron's Road and Mount Doom.
- **Stepped Gothic-Industrial Buttresses ("Wall Upon Wall"):** Towering vertical needle-like flying buttresses, serrated fin-walls, recessed pointed arches, and jagged iron barbs stacking upward in asymmetrical, cascading tiers so the silhouette remains hyper-craggy from every 360° camera angle.
- **The Twin Horned Crown & Lidless Eye:** At the dizzying summit, the central spire splits into two razor-sharp curved obsidian-and-iron horns framing a blazing, hovering fiery oval vortex—the **Eye of Sauron**—rotating to sweep a piercing searchlight beam across Gorgoroth and toward the Black Gate.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Obsidian & Black Adamant | Fractured volcanic glass-stone & matte black masonry | `0.55–0.78` | `0.10` | Subtle sharp rim sheen catching red volcanic skylight |
| Gothic Iron Buttresses | Dark forged steel ribs, spiked fins, riveted armor plates | `0.42–0.62` | `0.85–0.95` | Metallic highlights separate layered buttresses in dark fog |
| Recessed Furnace Slits | Tiny incandescent forge/window slits across mid-tiers | `0.20` | `0.0` | Emissive amber-orange `#FF6A14` providing crucial micro-scale cues |
| Lava Chasm & Viaduct | Glowing magma trenches far below the main approach bridge | `0.35–0.75` | `0.0` | Upward warm red-orange bounce light on lower arches |
| Lidless Eye Shader | Volumetric solar-plasma fire iris + vertical pitch-black slit pupil | Emissive Shader | N/A | Animated curl-noise plasma tendrils, intense HDR bloom (`#FFE875` → `#FF4500`) |

### Color Palette (Hex Codes)
- **Obsidian Core & Shadow:** `#121215`
- **Dark Forged Iron Buttresses:** `#25262B`
- **Volcanic Spur Slate Highlight:** `#3E3F46`
- **Forge Slit & Magma Bounce:** `#D9480F`
- **Eye of Sauron Outer Flame:** `#FF5E00`
- **Eye of Sauron Inner Corona:** `#FFD859`
- **Gorgoroth Storm Zenith:** `#1D1A21`

### Scale, Proportions & Elevation Notes
- **In-Universe Cinematic Scale:** While Tolkien left Barad-dûr's exact height unmeasured (deliberately dwarfing the 500-ft Orthanc), Wētā's cinematic spatial calculations place Barad-dûr at roughly **3,300 to 5,000 ft (~1,000 to 1,500 m)** tall—effectively skyscraper-upon-mountain scale so its fiery summit looms visibly from 30+ miles away across Gorgoroth and even from the Black Gate.
- **Wētā Bigature Proportions:** Built across massive modular shooting sections—including a **1:166 scale** bigature reaching **~26 ft (~8 m)** across assembled sections and a dedicated **~9 ft (~2.7–3 m)** upper tower hero bigature photographed on smoke-filled motion-control stages.
- **Scale Cue Criticality (WebGPU):** Because Barad-dûr is `1,000–1,500 m` tall, tiny repeating glowing forge windows (`0.5–1.5 m` wide), dense tiers of narrow Gothic buttresses, and multiple layers of distance-attenuated volcanic fog wrapping the mid-tower are mandatory to sell its impossible height.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Tower-as-Lighthouse:** The Lidless Eye acts as the dominant scene key light at the summit—casting intense warm-orange rim light (`#FF6B1A`) down the jagged obsidian horns and radiating an animated volumetric spotlight cone sweeping through thick ash clouds below.
- **Atmospheric Layering:** Stratified volcanic smog wrapping the mid-sections of the tower (`400–800 m` altitude) so the lower fortress fades into dark charcoal haze while the horned summit pierces dramatically above the cloud deck.

### Film / TV Visual Design Provenance
- **Concept Designer:** **John Howe** established the terrifying vertical silhouette of jagged iron ramparts, layered Gothic buttresses, and horned crown.
- **Physical Realization:** Supervised by Wētā Workshop co-founder **Richard Taylor**, with senior model maker **David Tremont** leading the intricate physical bigature build (later replicated 1:1 in Wētā's 530 mm polystone Barad-dûr environment collectible).

### Iconic Camera Sightlines
1. **Gorgoroth Low-Angle Reveal:** Extreme wide `24 mm` shot from the cracked slag floor near the base of the great viaduct bridge, tilting steeply up 1,500 m of receding spiked Gothic iron buttresses disappearing into swirling ash clouds toward the blazing Eye.
2. **Sweeping Orbital Flyover (FOTR/ROTK):** Dynamic aerial crane/orbit circling the twin horned crown (`35–50 mm`) as volcanic ash whips past the lens and the fiery Eye pivots directly toward the camera.
3. **Mount Doom / Barad-dûr Twin-Peak Composition:** Telephoto `100 mm` shot from the slopes of Orodruin looking northeast across the smoking plains of Gorgoroth toward Barad-dûr's jagged spire piercing the red storm horizon.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Barad-dûr Twin Horned Crown pinnacle; animated WebGPU Lidless Eye volumetric billboard/mesh shader + sweeping light cone; colossal fortified southwest bridge & main iron gate; jagged mountain-spur base plinth.
- **Procedural / Instanced WebGPU Kits:** Modular stepped Gothic-iron flying buttresses (3 LOD tiers); serrated spike-fin rampart strips; procedural micro-window emissive trim-sheet (for thousands of tiny forge lights); swirling stratified cloud/ash rings wrapping the tower shaft.

### Verified Public Reference URLs
- [Barad-dûr — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/Barad-d%C3%BBr)
- [Barad-dûr — Encyclopedia of Arda](https://www.encyclopedia-of-arda.com/b/baraddur.html)
- [Mordor & Barad-dûr — Wikipedia](https://en.wikipedia.org/wiki/Mordor)
- [Barad-dûr Fortress of Sauron Environment — Wētā Workshop](https://www.wetanz.com/us/barad-dur)
- [Tower of Barad-dûr Miniature — Wētā Workshop](https://www.wetanz.com/us/tower-of-barad-dur)

---

## 8. Southlands / Tirharad / Ostirith (*The Rings of Power* S1 Pre-Eruption)

### Overview & Visual Identity
The lush, verdant, pastoral river valley that existed for millennia *before* becoming the blasted wasteland of Mordor. Set beneath the brooding dormant silhouette of Mount Doom and ringed by steep green alpine ridges, the Southlands contrast humble, weathered human frontier survival (**Tirharad**) against the stark, austere, imposing ancient stone architecture of the Elven-held **Watchtower of Ostirith** and its concealed **basalt dam-reservoir** engineered by Morgoth's followers as a geological weapon.

### Architectural Silhouette & Massing Grammar
- **Terraced Green Valley:** Sweeping emerald pastures, winding riverbeds, pine-dotted foothills, and terraced farmland nestled inside a natural alpine bowl (the future basin of Gorgoroth/Núrn).
- **Tirharad Frontier Village:** Low-slung, organic, asymmetrical clusters of humble timber-frame, mud-plaster, and drystone cottages topped with steep, shaggy faux-thatch roofs, unpaved muddy lanes, wooden livestock pens, a dark timber tavern, and the iconic **ancient stone village well** tangled in giant gnarled tree roots.
- **Watchtower of Ostirith:** A tall, austere, vertical dark-stone watchtower perched dramatically atop a jagged rocky crag dominating the entire valley—slender, defensive Elven-built stonework (weathered by centuries of occupation) connected by narrow cliffside stone steps and a cantilevered lookout deck.
- **The Hidden Basalt Dam & Reservoir:** Immediately behind/beneath Ostirith lies a vast mountain lake retained by a colossal, monolithic **columnar-basalt dam wall** disguised to resemble natural geological cliff strata, concealing an ancient dark-craft mechanical hilt-key lock and subterranean sluice channels leading directly toward the dormant volcano.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Tirharad Mud-Plaster & Drystone | Earthy uneven lime-mud stucco over rough fieldstone bases | `0.88–0.96` | `0.0` | "Melting" earthen vernacular blending into valley soil |
| Shaggy Thatch Roofs | Layered weathered straw/reed thatch with moss patches | `0.92–0.98` | `0.0` | Silhouetted jagged eaves, darkened rainwater drip lines |
| Ostirith Watchtower Stone | Aged dark grey-brown hewn stone & weathered timber balconies | `0.80–0.92` | `0.05` | Subtle ancient Elven vertical fluting overlaid with moss & wear |
| Columnar Basalt Dam | Dark hexagonal/vertical fractured volcanic basalt blocks | `0.78–0.90` | `0.0` | Wet water-seepage sheen (`roughness 0.25`) along sluice seams |
| Alpine Pasture & Pines | Rich emerald grass, mossy boulders, damp valley dirt roads | `0.82–0.94` | `0.0` | Vibrant pre-eruption contrast against S1 Ep6–7 volcanic ash |

### Color Palette (Hex Codes)
- **Southlands Emerald Pasture:** `#4B6B3B`
- **Alpine Shadow Pine / Ridge:** `#293D2D`
- **Tirharad Mud-Plaster Wall:** `#A6967E`
- **Weathered Thatch Roof:** `#6E624A`
- **Ostirith Basalt & Dam Stone:** `#383A3E`
- **Mountain Reservoir Deep Water:** `#2E4A52`
- **Pre-Eruption Temperate Sky:** `#9FBAD0`

### Scale, Proportions & Elevation Notes
- **Tirharad Village:** Compact frontier settlement (~`180–250 m` across) of ~30–40 low 1-to-2 story cottages (`4–7 m` ridge height).
- **Ostirith & Basalt Dam:** Watchtower rising `~35–45 m` above its rocky spur (`~120–160 m` above the valley floor); the concealed columnar-basalt dam wall spans `~90–140 m` wide across the gorge and stands `~45–60 m` high, holding back an elevated alpine reservoir.
- **Production Scale:** Built largely as full-scale practical exterior sets in New Zealand under Ramsey Avery's motto: *"Anything that could be real, should be real."*

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Before the Shadow (Pastoral Golden-Overcast):** Crisp New Zealand temperate daylight (`elevation 30°–45°`, warm natural `#FFF4E0` sun alternating with brooding rolling mountain cloud shadows); soft valley morning mist hanging over green pastures and the mountain lake—designed intentionally to maximize emotional shock when transformed into the crimson-black ash hellscape of Mordor.
- **Night Siege at Tirharad:** Cool deep slate-blue moonlight (`#283B4D`) broken by flickering warm village torches (`#FF8B2E`) and Orc trench fires snaking across the surrounding hillsides.

### Film / TV Visual Design Provenance
- **Production Designers:** **Ramsey Avery** (Series Production Designer, S1) & **Rick Heinrichs** (early visual development).
- **Concept & Set Designers:** **Rodolfo Damaggio** (Ostirith watchtower & basalt dam concepts), **Julien Gauthier** (Tirharad & Southlands keyframes), and set designer **Haroun Barazanchi** (Tirharad village layout & root-wrapped village well).
- **Architectural Philosophy:** Deliberately earthen, fragile, and low-tech to contrast sharply with the towering imperial white marble of Númenor and the ethereal heights of Lindon.

### Iconic Camera Sightlines
1. **Ostirith Overlook Across the Southlands (Pre-Mordor Reveal):** High `35 mm` wide shot from Ostirith's stone parapet looking across the sprawling emerald valley, tiny thatch roofs of Tirharad below, and the quiet dormant peak of Orodruin rising on the far horizon.
2. **Tirharad Village Well & Lane:** Intimate eye-level `50 mm` framing past ancient gnarled roots breaking through the stone well pavers, down a muddy timber-and-thatch cottage alley toward green misty hills.
3. **The Dam Breach (Cataclysm Trigger):** Dramatic `28 mm` low-angle shot at the foot of the towering columnar-basalt dam wall as dark floodwaters explode through fracturing stone sluices into the jagged orc-dug gorge below.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Watchtower of Ostirith (rock spur + slender stone tower + cantilevered parapet); Columnar-Basalt Dam wall with hidden Sauron-key sluice relief & fracturing water-breach state; Tirharad central stone well wrapped in ancient tree roots; Tirharad timber tavern.
- **Procedural / Instanced WebGPU Kits:** 5–6 modular mud-plaster & shaggy-thatch frontier cottage variants; wooden split-rail fences, hay carts & stone walls; columnar basalt rock cliff stamps; terraced valley grass/pine foliage instancing; excavated Orc trench & wooden canopy sun-shade kits (for Episode 5–6 transition state).

### Verified Public Reference URLs
- [Ramsey Avery Official Portfolio — *The Rings of Power*](https://www.ramseyaverydesign.com/work/the-lord-of-the-rings-the-rings-of-power)
- [Dezeen — Ramsey Avery Production & Set Design Architecture Interview](https://www.dezeen.com/2022/09/16/rings-of-power-amazon-production-set-design-architecture-interview/)
- [Rodolfo Damaggio — Ostirith & Southlands Concept Art (ArtStation)](https://damaggio.artstation.com/projects/klbGJK)
- [Julien Gauthier — Southlands / Tirharad Concept Art (ArtStation)](https://www.artstation.com/artwork/JeK3Qz)
- [Julien Gauthier — *Rings of Power* Environment Art (ArtStation)](https://www.artstation.com/artwork/kQb0k6)
- [Tirharad — Terra Media / LOTR Wiki](https://terramedia.fandom.com/wiki/Tirharad)

---

## 9. Númenor — Armenelos & Rómenna (*The Rings of Power* S1 & S2)

### Overview & Visual Identity
The golden-age "Atlantis of Middle-earth"—the star-shaped island empire of mortal Men at the zenith of maritime, architectural, and artistic mastery. Guided by Tolkien's famous playful letter comparing Númenor to **Venice**, *The Rings of Power* fuses sunlit Mediterranean white marble, burnished gold, classical Greco-Roman / Carthaginian / Near-Eastern monumentality, and a breathtaking **"Vertical Venice"** water-canal urbanism across the capital **Armenelos** and the grand coastal port infrastructure inspired by **Rómenna**.

### Architectural Silhouette & Massing Grammar
- **Colossal Sea-King Harbor Statues:** Guarding the sweeping bay entrance stand monumental carved white-stone colossi:
  - **Eärendil the Mariner:** Towering figure extending an open, welcoming hand skyward (deliberately aligned so at night it points toward Eärendil's Star), wearing the Silmaril on his brow with a sculpted white bird (**Elwing**) perched on his shoulder.
  - **Ulmo (Lord of Waters):** Monumental sea-Vala companion statue honoring the Sea-Lord who gifted the island. *(Note: Their open-handed welcome is an intentional visual foil to the stern, warning palm of the Third Age Argonath!)*
- **"Vertical Venice" Tiered Canals & Aqueducts:** Multi-level urban amphitheater climbing steep coastal cliffs above a crescent harbor—linked by arched stone canal overpasses, hydraulic water locks, elevated aqueducts carrying sky-gondolas, terraced plazas, and sweeping colonnaded staircases.
- **Domed Royal Palaces & White Tree Court (Armenelos):** Soaring gilded and white-marble ribbed domes, sunlit loggias, fluted columns, and the serene upper palace court housing **Nimloth** (the White Tree of Númenor, shedding delicate white blossoms), framed behind by the distant sacred volcanic cone of **Meneltarma**.
- **Two-Layer Cultural Evolution:** Older foundational harbor & sea-shrine layers display graceful, curved **Elvish-influenced sea/wave motifs** (including the carved relief of sea-maia **Uinen** inside the coastal dungeon); newer imperial plazas favored by Pharazôn feature heavier, sharper, hyper-monumental **Manish Greco-Roman stone geometry**.
- **Harbor Infrastructure & White-Sailed Caravels (Rómenna Lineage):** Massive stone breakwaters, grand arched shipyards and dry docks, bronze braziers, and sleek, multi-masted white-sailed Númenórean caravels/galleys adorned with gilded swan-wing prows and crisp sun/sea heraldry.

### Materials & PBR Surface Spec
| Surface | Material Description | Roughness | Metalness | Notes |
|---|---|---|---|---|
| Istrian White Marble | Luminous warm-cream & sunlit white dressed marble | `0.28–0.46` | `0.0` | Crisp subsurface warmth in direct Mediterranean sun |
| Burnished Gold & Bronze Trim | Gilded dome ribs, frieze moldings, ship figureheads, railings | `0.18–0.32` | `0.90–0.98` | Catches dazzling warm golden sun glints across the skyline |
| Terracotta & Azure Tile Accents | Sun-baked Mediterranean roof tiles & deep turquoise mosaic bands | `0.55–0.72` | `0.0` | Subtle warm color breaks among white stone tiers |
| Aegean-Blue Harbor Water | Crystal-clear turquoise-to-deep-cobalt sunlit bay & canals | `0.04–0.14` | `0.0` | Caustics along shallow marble steps, bright white boat wakes |
| Caravel Timber & Linen Sails | Polished cedar/mahogany hulls + billowing ivory-gold sails | `0.42–0.78` | `0.05` | Subsurface translucency on backlit white sails |

### Color Palette (Hex Codes)
- **Istrian White Marble:** `#F4EFE4`
- **Warm Marble Shadow (Mediterranean Blue-Grey):** `#9EABB8`
- **Burnished Imperial Gold:** `#D6A849`
- **Sun-Baked Terracotta Accent:** `#C26B4A`
- **Númenor Bay Turquoise-Cobalt:** `#1E5B78`
- **Shallow Canal Aqua:** `#3A8D9E`
- **Golden-Hour Sky Zenith:** `#4A8CC7`
- **White Tree Blossom / Sail Ivory:** `#FAF7F0`

### Scale, Proportions & Elevation Notes
- **In-Universe & Show Scale:**
  - Colossal harbor statues (Eärendil & Ulmo): **~120–160 m (`400–525 ft`)** tall—rivaling/exceeding the Colossus of Rhodes and Argonath, dwarfing approaching caravels passing beneath their outstretched arms.
  - Tiered harbor cityscape: Sweeping semicircular bay `~2.5–4 km` across, climbing `200–350 m` up stepped terraces to the Royal Palace citadel.
  - Meneltarma backdrop (lore): Sacred central peak rising `~14,000 ft (~4,200 m)` on the inland horizon.
  - Númenórean Caravels/Galleys: `35–55 m` hull length, `25–35 m` mainmast height with billowing triangular/square white sails.
- **Production Scale:** Massive physical harbor quay, marketplace, canal, ship, and palace courtyard sets constructed in New Zealand (S1) and UK studios (S2), seamlessly extended into panoramic CG cityscapes by ILM, Wētā FX, and Rodeo FX.

### Lighting, Atmosphere & WebGPU Post-Processing Mood
- **Sunlit Golden-Hour Mediterranean:** High-clarity, high-dynamic-range sunlit atmosphere (`elevation 22°–35°`, golden `#FFE9BE` key sun, crisp azure `#6BA8DE` skylight bounce, sparkling water specular glints). Subtle warm salt-air haze softening distant aqueduct tiers and Meneltarma.
- **Twilight / Eärendil's Star Mood:** Deep violet-indigo dusk (`#1C2A4A`) with warm amber oil-lamps glowing along every terraced canal, reflecting vertically in the calm harbor water while Eärendil's statue aligns with the first bright evening star.

### Film / TV Visual Design Provenance
- **Production Designers:** **Ramsey Avery** (S1 creator of Númenor's "Vertical Venice" architecture, canal-lock transport, and Elvish-to-Manish stylistic evolution) & **Kristian Milsted** (S2).
- **Concept Art & VFX:** **Pablo Dominguez** (ILM keyframes & Armenelos architectural explorations), Wētā Workshop, ILM, and AWN-documented multi-studio environment pipeline.
- **Design Linkage to LOTR Trilogy:** Avery deliberately designed Armenelos as the living, colorful, golden-age zenith from which Peter Jackson's Third Age Minas Tirith and Osgiliath descend as "ghosts" (stripped of gold, canals, and warmth).

### Iconic Camera Sightlines
1. **Entering the Bay Beneath Eärendil (Galadriel's Arrival):** Low `28 mm` wide shot from the bow of a ship gliding between the colossal sea-king harbor statues, framing the shimmering white-and-gold amphitheater of tiered aqueducts, domes, and waterfalls climbing toward Meneltarma.
2. **Vertical Venice Canal Overpass:** Medium-wide `35 mm` framing down a sunlit marble canal canyon crisscrossed by stacked stone aqueduct bridges, gliding sky-gondolas, hanging golden banners, and bustling terraced marketplaces.
3. **White Tree Palace Overlook (Nimloth Court):** Elevated `50 mm` backlit golden-hour shot through fluted marble arches as white blossoms drift from Nimloth across the palace balcony overlooking the entire sunlit bay and anchored white-sailed fleet.
4. **Night Alignment (Eärendil's Star):** Dramatic low upward `35 mm` silhouette from the lantern-lit harbor wharf looking up along the welcoming outstretched arm of Eärendil's colossus pointing directly at a blazing evening star.

### Hero Props & Modular Kitbash Assets
- **Hero Sculpt Assets (Blender/Tripo):** Colossus of Eärendil (with Silmaril brow & Elwing bird on shoulder); Colossus of Ulmo; Númenórean white-sailed caravel/galley (swan-wing prow, gilded stern, cloth-sim sails); Royal Palace gilded central dome & grand staircase; White Tree of Númenor (Nimloth) with animated falling blossom particles; Uinen sea-maia relief carving.
- **Procedural / Instanced WebGPU Kits:** Tiered classical marble aqueduct & canal overpass modules; arched harbor dry-dock & breakwater segments; Venetian-style gondola/skiff hulls; 8–10 modular white-marble & terracotta-roofed Mediterranean townhouses for terraced hillside instancing; gilded sun-and-wave banners, bronze harbor braziers & marble balustrade railings.

### Verified Public Reference URLs
- [Númenor — LOTR Fandom Wiki](https://lotr.fandom.com/wiki/N%C3%BAmenor)
- [Númenor — Wikipedia](https://en.wikipedia.org/wiki/N%C3%BAmenor)
- [SlashFilm — Exclusive: How Númenor's Design Mixes Myth With Real-Life History (Ramsey Avery)](https://www.slashfilm.com/1005383/numenors-design-in-the-rings-of-power-mixes-myth-with-real-life-history-exclusive/)
- [GamesRadar — *The Rings of Power* Númenor Harbor Statues (Eärendil & Ulmo)](https://www.gamesradar.com/the-rings-of-power-numenor-statues-earendil-ulmo/)
- [AWN — VFX & World-Building Behind *The Rings of Power*](https://www.awn.com/vfxworld/massive-creative-fellowship-behind-lord-rings-rings-power)
- [Pablo Dominguez / ILM — Númenor & Armenelos Concept Art (ArtStation)](https://www.artstation.com/artwork/VJdKqP)
- [Númenor Environment Concept Art (ArtStation)](https://www.artstation.com/artwork/qeG13e)
- [Wētā Workshop — *Rings of Power* Concept Art (ArtStation)](https://www.artstation.com/artwork/KevVVx)

---


---

# Group B — Rohan, Isengard, Fangorn, Misty Mountains, Khazad-dûm, Rivendell & Lothlórien

# Middle-earth 3D WebGPU World & Cinema Reference Bible — Group B

**Region Scope:** Rohan, Isengard, Fangorn, Misty Mountains, Khazad-dûm / Moria, Rivendell & Lothlórien  
**Screen Corpus:** Peter Jackson's *The Lord of the Rings* (2001–2003) & *The Hobbit* (2012–2014) trilogies; Amazon Prime Video's *The Lord of the Rings: The Rings of Power* (Seasons 1 & 2, 2022–2024)  
**Purpose:** Visual, architectural, PBR material, color-palette, lighting, scale, camera-sightline, and hero-prop reference for WebGPU 3D world-building and cinematic rendering.

---

## Cross-Region Design Language Matrix

| # | Location | Screen Sources | Primary Silhouette | Dominant Material Grammar | Signature Lighting Mood | Weta / RoP Production Anchors |
|---|---|---|---|---|---|---|
| 1 | **Isengard & Tower of Orthanc** | LOTR FOTR / TTT / ROTK | 500-ft four-horned black spire centered in a 1-mile stone ring | Seamless gleaming black Númenórean obsidian-basalt, raw iron, churned mud | Cold overcast slate vs. sulfurous furnace under-glow | Weta 1:35 Orthanc wax-to-resin bigature; ~100-ft diameter ring layout; Harcourt Park & Dart River NZ |
| 2 | **Helm's Deep (Hornburg & Deeping Wall)** | LOTR TTT | Horseshoe gorge fortress, sweeping curved curtain wall, cliff-wedged keep | Rough-hewn rain-slick limestone/granite, wet timber, iron grates | Torrential blue-slate night storm + amber torch/explosive flashes | Alan Lee & John Howe; Grant Major; Weta 1:35 & 1:4 bigatures; Dry Creek Quarry NZ |
| 3 | **Edoras & Meduseld** | LOTR TTT / ROTK | Isolated tussock hill, terraced timber palisade, horse-gabled Golden Hall | Aged oak/pine timber, golden reed thatch, stepped turf roofs, river stone | Crisp high-altitude sunlight, wind-swept golden plains | Alan Lee; Grant Major & Dan Hennah; Mount Sunday (611 m) Rangitata Valley NZ |
| 4 | **Fangorn Forest** | LOTR TTT | Primeval cathedral canopy of gnarled multi-trunk beech/oak/bog-pine | Lichen-crusted bark, emerald pillow moss, wet boulders, dark leaf litter | Damp emerald-teal twilight pierced by misty volumetric sun shafts | Snowdon Forest / Takaro Road (Te Anau) & Mavora Lakes NZ; Stone Street practical/CG Ents |
| 5A | **Khazad-dûm (Second Age Golden Age)** | *Rings of Power* S1 & S2 | Sunlit vertical mountain chasms, brutalist-faceted halls, terraced hanging gardens | Gold-veined granite, hammered brass/bronze, polished silver/crystal mirrors | Piercing golden-white solar shafts, caustic waterfall bounce, molten forge glow | Ramsey Avery (S1), Kristian Milsted (S2), Wētā FX (S1), The Yard VFX (S2, ~250 shots) |
| 5B | **Moria / Khazad-dûm (Third Age Ruin)** | LOTR FOTR | Endless blackened column forest, narrow un-railed chasm bridge, cliff-carved West-gate | Soot-stained basalt/granite, chipped carved masonry, mithril/ithildin inlay | Pitch-black void, cold blue starlight/shafts, fiery Balrog abyssal under-glow | Alan Lee & Grant Major; Weta forced-perspective pillar & chasm bigatures |
| 6 | **Caradhras, Misty Mountains & Mirrormere** | LOTR FOTR | Razor snow-plumed alpine horns, sheer blizzard ledges, oval glacial cirque tarn | Red-tinged alpine schist/granite, wind-scoured marble karst, glacial snow & black mirror water | High-contrast whiteout storm vs. crisp cobalt twilight & daytime star-reflection | Mount Earnslaw (Caradhras), Mount Owen (Dimrill Dale), Lake Alta / Remarkables, Mt. Olympus NZ |
| 7 | **Rivendell (Imladris)** | LOTR + *The Hobbit* | Steep waterfall cleft, asymmetrical Art Nouveau curved pavilions & cantilevered bridges | Cream/ivory carved limestone, curved warm cedar/stained timber, copper-verdigris roofs | Perpetual golden-hour autumn twilight, mist-diffused waterfall shimmer | Alan Lee, Grant Major, Dan Hennah (Alphonse Mucha / Art Nouveau); Weta 1:24 bigature; Kaitoke Regional Park NZ |
| 8 | **Lothlórien (Caras Galadhon)** | LOTR FOTR | Colossal silver-barked Mallorn trunks supporting tiered canopy *talans* (*flets*) & spiral stairs | Pale silvery-grey bark, golden leaves, pale bentwood/birch filigree, acid-etched silver-tin tracery | Ethereal moonlit cyan-blue & silver bloom punctuated by warm star-lanterns | Alan Lee, Gus Hunter, Grant Major; Weta 1:12 bigature & 8 m practical trunks; Paradise / Glenorchy & Fernside NZ |

---

## 1. Isengard & Tower of Orthanc

**Canonical Names:** Isengard (*Angrenost*, "Iron Fortress"), Ring of Isengard, Nan Curunír (Wizard's Vale), Tower of Orthanc ("Mount Fang" / "Cunning Mind")  
**Screen Appearances:** *The Fellowship of the Ring* (2001), *The Two Towers* (2002), *The Return of the King* (2003)

### Architectural Silhouette & Massing
- **Tower of Orthanc:** Monolithic needle-like spire rising dead-center in the flat circular plain of Isengard. Constructed from four fused, multi-faceted piers of seamless black Númenórean stone that taper upward and split at the summit into **four razor-sharp, knife-edged cleft horns** framing a flat, circular star-gazing platform (where Gandalf is imprisoned). Vertical fluted ribs, stepped Gothic-industrial buttresses, and triangular chevron recesses catch specular highlights along every vertical edge.
- **Entry & Interior Threshold:** A single monumental eastern stone stair (canonically **27 broad steps**) climbs to a heavy iron door, surmounted by a narrow arched window and stone balcony overlooking the courtyard.
- **Ring Wall (Ring of Isengard):** A continuous circular black-stone rampart enclosing a shallow bowl **~1 mile (~1.6 km) in diameter**, fused seamlessly into the northern cliffs of Mount Methedras.
  - **South Gate:** Deep arched tunnel bored straight through the thick rock wall, gated by massive double iron doors with steel hinges/bars and flanked by internal guard-chambers.
  - **Northeast Water-Gate:** Heavy grated iron portcullis allowing the **River Isen** to enter the ring.
- **Three Distinct Environmental States (WebGPU Scene Variants):**
  1. **Pre-Ruin / Green Isengard (FOTR):** Radial stone avenues converging on Orthanc through manicured orchards, flowering gardens, groves, and clear stone-lined channels.
  2. **Industrial Hellscape (TTT):** Every tree felled; radial ground torn open into deep concentric **subterranean forge caverns** laced with timber scaffolding, pulley hoists, slag ramps, smoky furnace chimneys, and mud pits spawning Uruk-hai. To the north stands **Saruman's Hydro-Dam**—a timber-and-stone timber-crib barrage holding back a swollen reservoir of the River Isen.
  3. **Flooded Ruin (TTT / ROTK):** Breached northern dam unleashes a violent torrent through the NE water-gate and over the shattered southern wall, submerging the caverns in steaming black floodwater with Orthanc standing unscathed like an obsidian island.

### Scale, Elevation & Spatial Metrics
- **Tower Height:** **500 ft (~152 m)** from valley floor to the summit platform between the four horns (horn tips rise ~15–20 m higher).
- **Ring Diameter:** **~1 mile (~1,609 m)** rim-to-rim; perimeter wall height ~15–25 m with sloped outer glacis.
- **Weta Workshop Bigature Scale:** Orthanc primary filming bigature built at **1:35 scale** (hand-sculpted in wax and cast in resin for razor-sharp obsidian geometry); full circular Isengard valley layout built ~100 ft (~30 m) across on stage for aerial fly-throughs and water-flooding sequences.

### Materials & WebGPU PBR Specifications
- **Orthanc Obsidian-Basalt:** Near-black anisotropic volcanic stone (`albedo: #14171D`, `roughness: 0.22–0.38` on honed vertical facets, `0.55` on weathered horizontal ledges, `metalness: 0.08`, crisp chamfered normal map to catch grazing sky/moonlight rim highlights).
- **Ring Wall Masonry:** Coarser dark basalt (`#262A30`, `roughness: 0.72–0.85`).
- **Industrial Caverns & Pits:** Wet churned clay-mud (`#2A231E`, `roughness: 0.25–0.45`), charred timber scaffolds (`#1F1915`, `roughness: 0.85`), forged pig-iron grates & chains (`#383C42`, `metalness: 0.88`, `roughness: 0.45`), molten slag channels (`emissive: #FF5511`).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Primary Monolith | Orthanc Obsidian | `#14171D` | Tower core, four cleft horns, specular edges |
| Secondary Stone | Ring Basalt | `#2C313A` | Circular wall, radial causeways, 27-step stair |
| Pre-Ruin Foliage | Wizard's Vale Green | `#3E5C35` | Pre-ruin orchards, lawns, Harcourt Park trees |
| Industrial Ground | Scorched Ash & Mud | `#332B26` | Felled wasteland, churned Uruk pits |
| Furnace Accent | Forge Molten Ember | `#FF5A1F` | Subterranean smelter glow, furnace vents |
| Sky / Atmosphere | Storm Slate Mist | `#6A7885` | Overcast mountain clouds, steam rising from flood |

### Lighting, Atmosphere & Mood
- **Pre-Ruin (FOTR):** Soft dappled afternoon sunlight filtering through park-like foliage, clean alpine mountain air, cool blue-grey shadows against polished black stone.
- **Industrial Era (TTT):** Oppressive ash-laden overcast sky (`#5A6570`), dense industrial soot plumes rising vertically from concentric pits, dramatic under-lighting from subterranean lava/furnace shafts painting Orthanc's lower flanks orange (`#FF5A1F`) against a cold steel zenith.
- **Post-Flood:** Cool misty dawn light, mirror-like dark floodwater reflecting Orthanc's silhouette, swirling white steam plumes erupting from quenched forge vents.

### Production Design & Filming Lineage
- **Designers & Studios:** Grant Major (Production Designer), Alan Lee & John Howe (conceptual art), Weta Workshop model-makers (1:35 hand-sculpted wax/resin Orthanc bigature and massive valley ring bigature).
- **New Zealand Locations:** **Harcourt Park** (Upper Hutt, Wellington) for the lush Gardens of Isengard where Gandalf & Saruman walk and Orcs fell the trees; **Dart River Valley** (near Glenorchy/Paradise, South Island) for sweeping alpine backdrops of Nan Curunír with Orthanc composited in.

### Iconic Camera Sightlines
1. **The Vertigo Dive (TTT):** High aerial orbital shot descending past the four razor horns of Orthanc straight down into a fiery subterranean cavern shaft in one unbroken move.
2. **Approach Along the Radial Causeway (FOTR):** Low-angle symmetrical tracking shot from the South Gate tunnel framing Orthanc dead-center, towering 500 ft against snow-capped mountains.
3. **Orthanc Balcony Overlook (TTT):** Medium-wide angle from Saruman's eastern balcony looking down over 10,000 Uruk-hai massed across the blackened ring.
4. **Breaching of the Dam (TTT):** Sweeping wide from the northern mountain rim as floodwaters burst the timber dam and race toward the NE portcullis.

### Hero Props & Modular 3D Assets
- Orthanc summit star-platform & Palantír pedestal (obsidian plinth inside upper chamber), 27-step entry stair & iron door, South Gate tunnel portcullis & guardhouse arches, NE River Isen iron grating, timber furnace scaffolding & pulley cranes, Uruk-hai smelting bellows & bellows wheels, northern timber-crib hydro-dam, felled tree stumps & root craters.

### Verified Reference URLs
- Wētā Workshop — Tower of Orthanc Environment: https://www.wetanz.com/us/orthanc
- Wikipedia — Isengard: https://en.wikipedia.org/wiki/Isengard
- Wikipedia — Production of *The Lord of the Rings* (Bigatures): https://en.wikipedia.org/wiki/Production_of_The_Lord_of_the_Rings_film_series
- NZ Film Map — *Fellowship of the Ring* Filming Locations (Harcourt Park / Dart River): https://newzealandfilmmap.com/films/fellowship-of-the-ring/
- Away With Maja — NZ LOTR Filming Locations (Harcourt Park): https://www.awaywithmaja.com/lord-of-the-rings-film-locations-visit-new-zealand/

---

## 2. Helm's Deep (Hornburg & Deeping Wall)

**Canonical Names:** Helm's Deep (*Deeping-coomb*), The Hornburg, Deeping Wall, Glittering Caves of Aglarond, Helm's Dike  
**Screen Appearances:** *The Two Towers* (2002)

### Architectural Silhouette & Massing
- **Gorge Setting:** Wedged tightly into a sheer **horseshoe canyon** carved into the northern foothills of the White Mountains (*Ered Nimrais*) beneath the Thrihyrne peaks, creating a natural military chokepoint.
- **The Deeping Wall:** A massive, **sweeping concave-curved stone curtain wall** bridging the mouth of the gorge between the cliffside and the Hornburg spur (the iconic graceful curve was specifically contributed by John Howe to augment Alan Lee's rugged designs). Topped with crenellated battlements and a broad parapet walk wide enough for four men abreast.
  - **The Culvert Drain:** A barred, arched stone water-drain at the base of the Deeping Wall where the Deeping-stream exits the gorge—the fortress's single structural flaw, blown open by Saruman's blasting powder.
- **The Causeway Ramp:** A long, narrow, steeply ascending stone viaduct ramp hugging the cliff flank, curving upward from the valley floor across a dry ditch straight to the outer **Hornburg Gatehouse** (forcing attackers into a narrow enfiladed kill-zone).
- **The Hornburg Keep & Great Horn Tower:** Built atop the jutting **Hornrock** stone spur anchored directly into the northern mountain cliff—a tiered Gondorian-built fortress of heavy battered stone walls, inner bailey courtyard, Great Hall, and the soaring round **Horn Tower** housing the colossal bronze Horn of Helm Hammerhand.
- **Glittering Caves (Aglarond):** Deep subterranean limestone caverns recessed behind the inner gorge wall, rich with stalactites, crystalline calcite formations, and echoing vaulted chambers sheltering the women and children of Rohan.

### Scale, Elevation & Spatial Metrics
- **Deeping Wall:** Canonically **20 ft (~6 m) high** and broad enough for four abreast; enlarged cinematically in the film to **~35–45 ft (~11–14 m)** tall to tower dramatically over siege ladders and 10,000 Uruk-hai.
- **Hornburg Keep & Tower:** Rising ~30–45 m above the outer courtyard floor, backed by sheer 150–300 m White Mountain cliffs.
- **Weta Workshop Bigatures & Quarry Set:**
  - **1:35 scale master bigature** for wide establishing vistas and Peter Jackson's tactical battle choreography (staged with ~40,000 miniature figures).
  - **1:4 scale "bigature"** (~50 ft / 15 m wide, ~20 ft / 6 m tall) built for forced-perspective shots and the physical explosive breaching of the Deeping Wall.
  - **Full-scale partial exterior sets** (gatehouse, causeway, battlements, culvert wall) built against the rock face at **Dry Creek Quarry** near Wellington and shot over ~120 consecutive rain-drenched night shoots.

### Materials & WebGPU PBR Specifications
- **Rain-Slicked Gondorian Limestone/Granite:** Heavy cyclopean ashlar blocks darkened by torrential rain (`albedo: #3E454C` wet, `#646B72` dry; `roughness: 0.22–0.38` when rain-coated with animated water-streak normal perturbation; `roughness: 0.80` under sheltered overhangs).
- **Gorge Cliff Rock:** Fractured dark grey schist/slate (`#2B3036`, `roughness: 0.78`, wet specular sheen on vertical faces).
- **Timber & Iron Fortifications:** Heavy iron-banded oak gate doors (`#36281E`, `roughness: 0.65`), wrought-iron culvert grate (`#2E3236`, `metalness: 0.85`, `roughness: 0.50`), bronze Horn of Helm (`#8C6D3F`, `metalness: 0.90`, `roughness: 0.32`).
- **Glittering Caves Calcite:** Translucent cream-amber crystal formations (`#D8C9B0`, `roughness: 0.15`, subtle subsurface/specular sparkle).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Primary Masonry | Wet Hornburg Slate | `#3E454C` | Deeping Wall, Hornburg keep, causeway |
| Gorge Cliff | White Mountain Shale | `#262B31` | Horseshoe canyon walls, Hornrock spur |
| Night Sky / Rain | Storm Indigo | `#182330` | Torrential night sky, ambient fill, wet reflections |
| Torchlight Accent | Brazier Amber | `#FF9638` | Rampart braziers, Uruk torches, interior halls |
| Blasting Fire | Orthanc Powder Flare | `#FFCF6B` | Culvert explosion flash, white-hot sparks |
| Dawn Relief | East-Slope Gold | `#F2C063` | Gandalf & Éomer's sunrise charge down the steep scree |

### Lighting, Atmosphere & Mood
- **Battle Night (Primary Mood):** Relentless blue-steel moonlight (`#4A6B8A`) piercing heavy storm clouds, thick falling rain sheets catching rim light, stark warm-vs-cool contrast from flickering orange wall braziers (`#FF9638`) and thousands of marching Uruk-hai torches below. Lightning flashes briefly reveal the full canyon silhouette.
- **Dawn Break (Climax):** Sudden blinding golden-white sunrise cresting the steep eastern ridge above the gorge (`#F2C063`), casting dramatic god-rays through clearing rain mist.

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee (primary fortress conceptual art), John Howe (iconic sweeping curved Deeping Wall), Grant Major (Production Designer), Dan Hennah (Supervising Art Director), Weta Workshop (1:35 & 1:4 bigatures; Leonard Ellis sculpted the 20th Anniversary cutaway environment miniature).
- **New Zealand Location:** **Dry Creek Quarry** off Haywards Hill Road, Lower Hutt (near Wellington)—working aggregate quarry whose sheer rock walls hosted both Helm's Deep and later repurposed sections of Minas Tirith (fully demolished post-filming).

### Iconic Camera Sightlines
1. **Valley-Floor Hero Reveal:** Low wide shot looking up the Deeping-coomb as the sweeping curved Deeping Wall and towering Hornburg emerge from rain mist against the jagged canyon horseshoe.
2. **Parapet Enfilade:** High tracking shot running lengthwise along the curving Deeping Wall battlements as Elven archers loose volleys into the torchlit sea of Uruk-hai below.
3. **Culvert Berserker Sprint:** Tight kinetic low-angle tracking down the wet outer apron straight toward the dark iron-grated drain opening.
4. **Causeway Ride-Out / Dawn Charge:** Steep high-angle vista from the eastern scree slope overlooking the entire breached fortress as sunlight breaks over the ridge.

### Hero Props & Modular 3D Assets
- Curved crenellated Deeping Wall modules + breach-damaged variant, arched iron-grated culvert drain, ascending stone causeway viaduct with parapet bollards, twin-leaf iron-studded Hornburg Gate & battering ram, Great Horn of Helm Hammerhand (mounted in belfry), cast-iron wall braziers, Uruk-hai barbed siege ladders & iron ballista bolts, Rohirrim sun-emblem banners, Glittering Caves stalactite clusters.

### Verified Reference URLs
- Wētā Workshop — Helm's Deep Environment: https://www.wetanz.com/us/helms-deep
- LOTR Fandom Wiki — Helm's Deep: https://lotr.fandom.com/wiki/Helm%27s_Deep
- LOTR Fandom Wiki — Deeping Wall: https://lotr.fandom.com/wiki/Deeping_Wall
- Wikipedia — Battle of Helm's Deep: https://en.wikipedia.org/wiki/Battle_of_Helm%27s_Deep
- NZ Film Map — Dry Creek Quarry (Helm's Deep): https://newzealandfilmmap.com/locations/dry-creek-helms-deep/

---

## 3. Edoras & Meduseld (The Golden Hall)

**Canonical Names:** Edoras ("The Courts"), Meduseld ("Mead-Hall" / The Golden Hall), Harrowdale, River Snowbourn, Barrowfields  
**Screen Appearances:** *The Two Towers* (2002), *The Return of the King* (2003)

### Architectural Silhouette & Massing
- **Landform:** A dramatic, isolated, wind-carved rocky knoll (**Mount Sunday**) thrusting abruptly out of a wide braided glacial river plain (Harrowdale / Snowbourn) ringed by snow-dusted White Mountain peaks (Starkhorn / Southern Alps).
- **Fortification & Village Terracing:** Enclosed at the hill's base by a deep earthen dike and heavy **sharpened-log timber palisade** with timber watchtowers and a single winding switchback street spiraling up through clusters of steep-pitched thatched and **stepped turf-roofed** timber cottages, stables, and smithies.
- **Meduseld (The Golden Hall):** Crowning the absolute summit on a stone-retained terraced plinth approached by broad ceremonial stone steps. Modeled explicitly on Anglo-Saxon mead-halls (*Heorot* from *Beowulf*) and Norse *langhus* / stave-church framing:
  - Long rectangular hall with slightly inward-sloping timber walls resembling an upturned Viking hull.
  - Steeply pitched, multi-tiered **golden reed-thatch roof** that gleams like burnished gold across the plains.
  - **Carved Horse-Head Gables:** Iconic crossed ridge-beam finials sculpted into rearing horse heads (echoing Hengist & Horsa and Germanic vernacular gable ornaments) along with Urnes/Ringerike interlaced wood carvings on door lintels, colonnade posts, and eaves.
  - **Interior:** Vast dim timber-columned nave lined with woven Rohirrim tapestries, central sunken fire-hearth sending smoke toward roof louvers, and a raised carved wooden **Throne Dais** framed by golden sun-burst metalwork.
- **The Barrowfields:** Two solemn rows of grassy earthen burial mounds lining the approach road at the foot of the hill, carpeted in tiny white star-shaped *simbelmynë* blossoms.

### Scale, Elevation & Spatial Metrics
- **Mount Sunday Elevation:** **611 m (2,005 ft)** above sea level, rising ~90–120 m above the braided Rangitata riverbed plain.
- **Meduseld Dimensions:** Full-scale practical interior/concept length **~50 m (~160 ft)** (comparable to historic royal halls at Yeavering and Lejre); exterior Mount Sunday summit set constructed at roughly **two-thirds forced-perspective scale** over 9 months to amplify the mountain's majesty against the Southern Alps.

### Materials & WebGPU PBR Specifications
- **Golden Reed Thatch:** Thick bundled golden straw (`albedo: #C59B43` sunlit, `#7A602E` shadowed; `roughness: 0.88–0.95`, anisotropic micro-fiber normal map, warm rim translucency).
- **Carved Aged Timber (Oak/Pine):** Weather-silvered exterior posts (`#6B5A48`, `roughness: 0.80`) and warm smoked oiled interior beams (`#4A321F`, `roughness: 0.55–0.65`) accented with hammered brass/gilded sun trim (`#D4A43C`, `metalness: 0.85`, `roughness: 0.30`).
- **Stepped Turf Roofs & Tussock Slopes:** Golden-ochre Canterbury tussock grass (`#9E8A4F`, `#7D7441`) and mossy sod tiles (`#5B693C`, `roughness: 0.92`).
- **Retaining Dry-Stone:** Grey-buff alpine river schist (`#73746F`, `roughness: 0.85`).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Hero Roof | Meduseld Sun-Thatch | `#C99D44` | Golden Hall roof, sunlit thatch peaks |
| Timber Structure | Smoked Rohirrim Oak | `#523B29` | Horse-head gables, columns, palisade logs |
| Plains Terrain | Canterbury Tussock | `#9E8B52` | Wind-swept tussock hill slopes & golden plains |
| Banner / Accent | Riddermark Forest Green | `#2A4B34` | Royal banners, green-and-gold tapestries |
| Mountain Backdrop | Alpine Snow-Slate | `#8A99A8` | Distant White Mountains / Southern Alps peaks |
| Sky / Atmosphere | High-Plain Pale Azure | `#A9C2D9` | Crisp windy sky, dust-lit sunbeams |

### Lighting, Atmosphere & Mood
- **Exterior:** Crisp, high-altitude, wind-whipped sunlight (`5400K–5800K`) raking across rolling golden tussock grasses and braided silver rivers; fast-moving cloud shadows sweeping across the valley floor; fluttering green-and-white horse banners creating constant kinetic life.
- **Interior (Meduseld):** Moody chiaroscuro—dark smoked timber rafters cut by narrow shafts of warm dust-mote sunlight entering through high gables and the open main doors, balanced by warm amber hearth firelight (`2400K`).

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee (definitive watercolor architectural vision), Grant Major (Production Designer), Dan Hennah (Art Director), Weta Workshop (carved woodwork, tapestries, armor, and collectible environments sculpted by Charlotte Key from original film blueprints).
- **New Zealand Location:** **Mount Sunday** in the upper Rangitata Valley, Hakatere Conservation Park, Canterbury (South Island). Entire practical Golden Hall facade and town structures were built to be dismantled cleanly with zero trace left on the conservation land.

### Iconic Camera Sightlines
1. **The Sweeping Helicopter Reveal (TTT):** Wide orbital crane/aerial push starting from the braided Snowbourn river plain and rising toward the sunlit Golden Hall perched atop Mount Sunday, with the wind-torn Rohan flag snapping in the foreground.
2. **Approach Through the Barrowfields:** Low telephoto shot down the grassy avenue framed by *simbelmynë*-dotted burial mounds with Edoras looming ahead.
3. **Meduseld Portico Overlook (Éowyn Shot):** Medium-wide from the top of the stone steps past carved horse-head porch pillars looking out across the vast empty golden plain toward distant snow peaks.
4. **Golden Hall Nave Axial:** Symmetrical interior one-point perspective down the tapestry-hung timber nave toward Théoden's raised throne dais.

### Hero Props & Modular 3D Assets
- Crossed carved horse-head gable finials, Meduseld timber portico & double sun-carved doors, wind-tattered White-Horse-on-Green flag & timber flagpole, Rohirrim wooden throne with sun-ray backrest, stepped turf-roof timber cottages, sharpened-stake palisade wall & timber gatehouse tower, burial barrows & *simbelmynë* white flower tufts, woven wall tapestries, hanging iron-and-wood chandeliers.

### Verified Reference URLs
- Wētā Workshop — The Golden Hall of Edoras: https://www.wetanz.com/us/golden-hall-of-edoras
- Wētā Workshop — Limited Edition Edoras: https://www.wetanz.com/us/limited-edition-edoras
- LOTR Fandom Wiki — Meduseld: https://lotr.fandom.com/wiki/Meduseld
- Wikipedia — Mount Sunday: https://en.wikipedia.org/wiki/Mount_Sunday
- Wikipedia — Architecture in Middle-earth: https://en.wikipedia.org/wiki/Architecture_in_Middle-earth
- NZ Film Map — Mount Sunday (Edoras): https://newzealandfilmmap.com/locations/mount-sunday-edoras/

---

## 4. Fangorn Forest

**Canonical Names:** Fangorn Forest (*Entwood*, *Taur-en-Faroth* / primordial remnant), Entwash (*Onodló*), Wellinghall, Derndingle  
**Screen Appearances:** *The Two Towers* (2002)

### Architectural Silhouette & Massing
- **Organic "Cathedral" Architecture:** No human or dwarven masonry exists here—Fangorn's spatial structure is entirely **primeval arboreal architecture**. Enormous, ancient, multi-trunked gnarled beech, oak, rowan, and bog-pine trees arch overhead like ribbed Gothic vaults, creating a claustrophobic, watchful labyrinth of twisted roots and moss-draped boughs.
- **Vertical Stratification:**
  - **Forest Floor:** Deeply uneven carpet of knotted surface roots, rotting fallen nurse-logs, thick emerald pillow-moss, ferns, damp lichen-encrusted boulders, and shallow dark **Entwash pools**.
  - **Mid-Canopy:** Interlocking twisted limbs hung with long pale curtains of old-man's-beard lichen (*Usnea*) and dripping wet vines.
  - **Upper Canopy:** Dense overlapping foliage blocking direct sky except for narrow rifts that admit misty shafts of twilight sun.
- **Canonical Landmarks within Fangorn:**
  - **Wellinghall (Treebeard's Dwelling):** Natural hillside open-air hall flanked by two colossal evergreen oaks forming a living arch, parallel moss-covered rock walls, and a sheer back cliff where a clear mountain spring cascades like a shimmering **silver water curtain** over a vaulted cave mouth.
  - **Derndingle (Entmoot Bowl):** Hidden circular bowl-shaped hollow enclosed by a dense dark hedge of evergreen holly-like trees, opening to a mossy grassy floor anchored by **three tall silver birches** at its center.
  - **Upper Entwash Cascades:** Rocky forested gorges where clear cold streams tumble over moss-coated boulders into mist-filled pools.

### Scale, Elevation & Spatial Metrics
- **Tree Scale:** Ancient hero canopy trees rise **25–45 m (80–150 ft)** with gnarled root buttresses spanning **4–8 m** across.
- **Ent / Treebeard Scale:** Treebeard stands **~14 ft (~4.3 m)** tall (massive anthropomorphic ancient oak/beech form), dwarfing Hobbits and blending seamlessly into surrounding trunks until moving.
- **Forest Extent:** Sprawls across the southeastern foothills of the Misty Mountains (southern slopes of Mount Methedras) down toward the plains of Rohan.

### Materials & WebGPU PBR Specifications
- **Gnarled Wet Bark & Lichen:** Deeply furrowed dark grey-brown bark (`albedo: #2E2923`, `roughness: 0.75–0.90`) heavily blended via world-space vertex/up-vector masks with velvety emerald pillow moss (`#2C4D27`, `roughness: 0.92`, fuzzy sheen) and pale sage-grey hanging lichen (`#8B9982`).
- **Mossy Forest Boulders:** Wet dark alpine greywacke (`#3A3F3B`, `roughness: 0.35–0.55` on damp facets, moss cap on upward-facing normals).
- **Entwash Pools & Water Curtain:** Dark tannin-tinted mirror water (`albedo: #0F1D18`, `roughness: 0.05`, crisp planar/SSR reflection of overhead twisted canopy and floating leaves).
- **Leaf Litter & Humus:** Wet decaying beech/oak leaves (`#3A2D1E`, `roughness: 0.45–0.65`).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Deep Canopy | Primeval Pine Shadow | `#122119` | Dense background foliage, deep shadows |
| Hero Moss | Fiordland Pillow Moss | `#2F5A2B` | Root drapes, boulder caps, wet forest floor |
| Bark / Roots | Ancient Bog-Pine Bark | `#3B3128` | Twisted multi-trunks, gnarled buttress roots |
| Hanging Lichen | Old Man's Beard Sage | `#8FA088` | Epiphytic drapes, misty rim accents |
| Volumetric Light | Damp Twilight Shaft | `#C5DEC8` | Cool green-tinted god-rays cutting mist |
| Gandalf Reveal | Blinding White Radiance | `#F5FAFF` | High-key bloom contrast (Gandalf the White scene) |

### Lighting, Atmosphere & Mood
- **Primary Mood:** Brooding, humid, ancient twilight—heavy low-lying ground mist (`exponential height fog`), desaturated cool emerald-teal ambient fill (`#1D332B`), and sporadic high-contrast volumetric sun shafts (`#C5DEC8`) catching floating pollen, spores, and damp mist particles.
- **Narrative Contrast Beat:** During the encounter with Gandalf the White, an intense blown-out pure white bloom (`#F5FAFF`) pierces the murky green gloom, turning the surrounding twisted trunks into stark silhouettes.

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee (moody watercolor forest studies & Ent designs), Grant Major, Weta Workshop & Weta Digital (Stone Street Studios practical animatronic Treebeard torso/arms seamlessly merged with full-CG Ents and studio root-labyrinth sets).
- **New Zealand Locations:** **Snowdon Forest / Takaro Road ("Bog Pine Paddock")**, ~15 km northeast of **Te Anau** in Fiordland—chosen specifically because its gnarled, multi-trunked bog pines and mossy hummock floor required almost no set dressing (later also used for Mirkwood plates in *The Hobbit*); **Mavora Lakes** area for Fangorn forest edges.

### Iconic Camera Sightlines
1. **Root-Level Hobbit Chase (TTT):** Low, claustrophobic handheld/steadicam tracking weaving between massive moss-draped root arches as shadows close in.
2. **Cathedral God-Rays (Three Hunters / Gandalf Reveal):** Low wide upward tilt through twisted multi-trunk silhouettes toward blinding white light flooding down through canopy mist.
3. **Wellinghall Silver Curtain:** Medium-wide framing from inside Treebeard's stone cave looking out through the shimmering backlit waterfall curtain into the mossy evergreen grove.
4. **Derndingle Entmoot Circle:** High canopy crane shot spiraling down into the clear grassy hollow ringed by towering sentient trees around three silver birches.

### Hero Props & Modular 3D Assets
- Multi-trunk gnarled bog-pine / beech hero trees (with flared buttress root skirts), moss-blanketed glacial boulders, hanging lichen vine curtains, fallen hollowed nurse-logs, giant fern fronds & toadstool clusters, Entwash rocky stream bed & mossy stepping stones, Treebeard / Ent silhouette variants, Wellinghall stone water-basin & silver cascade emitter, three Derndingle silver birches.

### Verified Reference URLs
- NZ Film Map — Snowdon Forest / Takaro Road (Fangorn): https://newzealandfilmmap.com/locations/snowdon-fangorn/
- Encyclopedia of Arda — Fangorn Forest: https://www.encyclopedia-of-arda.com/f/fangornforest.html
- Encyclopedia of Arda — Derndingle: https://www.encyclopedia-of-arda.com/d/derndingle.html
- Middle-earth Cinematic Universe Wiki — Fangorn: https://middle-earthcinematicuniverse.fandom.com/wiki/Fangorn

---

## 5. Khazad-dûm / Moria (Dual-Era Architecture Reference)

**Canonical Names:** Khazad-dûm (*Hadhodrond*, *Dwarrowdelf*, "Mansion of the Dwarves"), Moria ("The Black Pit"), Doors of Durin (West-gate), Twenty-first Hall, Chamber of Mazarbul, Bridge of Khazad-dûm  
**Screen Appearances:**
- **Era A — Second Age Golden Age:** *The Rings of Power* Season 1 (2022) & Season 2 (2024)
- **Era B — Third Age Ruin:** *The Fellowship of the Ring* (2001)

---

### ERA A: Khazad-dûm — Second Age Golden Age (*The Rings of Power* S1 & S2)

#### Architectural Silhouette & Massing
- **Design Philosophy (Ramsey Avery, S1; Kristian Milsted, S2):** Grounded in the Dwarves' maker-god **Aulë the Smith**—reverence for living stone rather than conquering it. Contrast against fluid vertical Art Nouveau Elven forms: Khazad-dûm expresses **monumental horizontal compression, brutalist Roman/megalithic engineering, and faceted diamond-like mountain geometry**.
- **Sunlit Vertical Chasms:** Colossal interior voids carved deep beneath the Misty Mountains, crossed at dizzying elevations by **soaring arched stone suspension bridges**, terraced cliff-cut galleries, and towering faceted buttresses.
- **Solar Vents, Light Shafts & Mirror Arrays:** Massive vertical shafts bored thousands of feet to the mountain peaks funnel daylight downward. Giant angled **polished silver and crystal mirrors** redirect and bounce natural sunbeams across chasms into residential tiers and farms (central Season 2 plotline when volcanic earthquakes block the solar vents and Stone-Singers like Disa use harmonic resonance to locate fault lines).
- **Terraced Hanging Gardens & Indoor Hydrology:** Beneath the light shafts flourish lush **terraced moss-and-crop hanging gardens** fed by cascading indoor mountain waterfalls (which simultaneously cool the industrial forges and generate humid, sparkling micro-climates).
- **Mechanical Forge Lifts & Royal Halls:** Heavy chain-and-counterweight **stone elevator lifts** ascending sheer shaft walls past glowing molten smelter bays, leading to Durin's monumental faceted Throne Room, bustling tiered markets, and the glowing deep-vein **Mithril cavern**.

#### Scale, Elevation & Spatial Metrics
- **Vertical Span:** Seven great levels above the gates and seven deeps below, with central chasm drops exceeding **300–500 m** from upper mirror-shaft portals down to misty subterranean river gorges and molten forge basins.
- **Set & VFX Realization:** Aimed for ~90% practical foreground sets on soundstages (heavily detailed carved stone archways, lifts, throne dais, gardens) extended into vast multi-kilometer full-CG chasms by **Wētā FX** (Season 1) and **The Yard VFX** (Season 2, ~250 shots including Houdini cymatic water simulations, dust-laden volumetric sun shafts, and massive structural rock collapses).

#### Materials & WebGPU PBR Specifications (Golden Age)
- **Gold-Veined Faceted Granite:** Warm grey-charcoal structural granite laced with metallic gold/pyrite mineral veins (`albedo: #4A4742`, `roughness: 0.55–0.75`; gold vein mask `#D4A548`, `metalness: 0.92`, `roughness: 0.25`).
- **Hammered Brass & Bronze Trim:** Angular geometric relief friezes, lift gears, and railings (`#B88A3E`, `metalness: 0.88`, `roughness: 0.30–0.42`).
- **Solar Mirror Arrays:** Mirror-polished silvered metal & faceted crystal reflectors (`#E8EEF5`, `metalness: 0.98`, `roughness: 0.04`).
- **Hanging Garden Flora:** Lush emerald cave-mosses, hanging ferns, terraced vegetable plots (`#3B6B32`, `roughness: 0.80`, bright subsurface bounce under direct light shafts).
- **Mithril Ore Vein:** Iridescent pale silver-blue crystalline glow (`albedo: #DCEEFF`, `emissive: #8CC8FF`, `metalness: 0.75`, `roughness: 0.15`).

#### Color Palette (Hex) — Second Age Golden Age
| Role | Name | Hex | Usage |
|---|---|---|---|
| Primary Stone | Carved Khazad Granite | `#484540` | Faceted walls, bridge arches, megalithic columns |
| Metallic Accent | Aulë Forged Gold-Brass | `#D19D3E` | Vein inlays, geometric friezes, royal armor/trim |
| Solar Shafts | Mountain Sunbeam Gold | `#FFE3A3` | Volumetric god-rays from mirror-aligned solar vents |
| Hanging Gardens | Subterranean Terraced Moss | `#3D6E34` | Lit agricultural terraces, hanging vines |
| Forge & Smelter | Molten Brass-Amber | `#FF6E1A` | Deep industrial forge lifts, bellows braziers |
| Chasm Mist | Humid Waterfall Cyan-Slate | `#39505C` | Distant atmospheric depth, caustic waterfall spray |

#### Lighting, Atmosphere & Mood (Golden Age)
- **Season 1 (Peak Prosperity):** Vibrant, humid, awe-inspiring—piercing golden-white solar rays slicing through swirling mining dust and waterfall mist, casting shimmering water caustics onto warm gold-veined granite, paired with rich amber forge glow from below.
- **Season 2 (Light Crisis):** Darker, grittier, psychologically tense (Kristian Milsted's shift)—blocked solar shafts extinguish the upper warm bounce, leaving gardens wilting in cold blue-grey shadow until Durin III's ring cracks open a blinding new fissure of sunlight.

---

### ERA B: Moria / Khazad-dûm — Third Age Ruin (*LOTR: FOTR*)

#### Architectural Silhouette & Massing
- **Hollin Gate (Doors of Durin / West-gate):** Seamless sheer cliff-face of smooth dark grey stone overlooking a black, stagnant, Watcher-haunted pool formed by the dammed River Sirannon, flanked by two gnarled ancient **holly trees**. Invisible by day; under starlight/moonlight, **ithildin** silver inlays illuminate an arched portal bearing the Hammer & Anvil, Seven Stars, Crown of Durin, Two Trees of Valinor, and Tengwar script (*"Speak, friend, and enter"*).
- **The Dwarrowdelf (Twenty-first Hall):** A breathtaking, endless subterranean cathedral forest of colossal fluted stone columns carved like petrified trees soaring into impenetrable blackness, arranged in vast orthogonal grids (Alan Lee & Grant Major drew from **Neoclassical, ancient Egyptian hypostyle halls, and Assyrian megalithic stone**). Floor littered with shattered masonry, dwarven bones, rusted weapons, and collapsed arch debris.
- **Chamber of Mazarbul (Chamber of Records):** Tight, claustrophobic rectangular masonry hall off the Twenty-first Hall, centered on **Balin's white monolithic stone sarcophagus** bathed in a solitary diagonal shaft of cold dusty daylight plunging from a high broken mountain vent; cracked stone double doors, shattered rune-inscribed chests, and the tattered *Book of Mazarbul*.
- **Second Hall & Bridge of Khazad-dûm:** A dizzying precipitous subterranean gorge split by a bottomless fiery chasm. Spanning the gulf is a **razor-narrow, arched stone bridge with no kerb or parapet**, engineered as a single-file defensive bottleneck leading directly toward the arch of the East-gate stair.

#### Scale, Elevation & Spatial Metrics (Third Age)
- **Doors of Durin:** Twin stone leaves ~4.5–5 m tall set flush into a ~60 m sheer cliff face.
- **Dwarrowdelf Columns:** Towering **30–50+ m tall** piers (~3–4 m diameter) receding for hundreds of meters into total darkness.
- **Bridge of Khazad-dûm:** Narrow ~1.5–2 m wide stone arch spanning ~18–25 m across a chasm hundreds of meters deep.
- **Weta Workshop Miniatures:** Massive forced-perspective polystyrene/balsa pillar hall bigatures and towering chasm/bridge bigatures standing several meters tall, filmed with motion-control cameras and blended with Stone Street Studios full-scale practical ruins.

#### Materials & WebGPU PBR Specifications (Third Age)
- **Soot-Blackened Basalt & Slate:** Heavily weathered, ash-choked, chipped stone (`albedo: #1E2126`, `roughness: 0.78–0.92`, edge-wear normal chipping).
- **Ithildin Portal Inlay:** Subtle metallic silver-blue emissive linework (`#A8D8FF`, `emissive` controlled dynamically by moonlight/trigger mask).
- **Balin's Tomb Slab:** Pale weathered limestone contrasting the dark room (`#8F8C84`, `roughness: 0.80`, deep carved Khuzdul Cirth runes).
- **Abyssal Chasm Glow:** Dynamic fiery orange-crimson bounce lighting rising from beneath the Bridge of Khazad-dûm (`#FF3B08`).

#### Color Palette (Hex) — Third Age Ruin
| Role | Name | Hex | Usage |
|---|---|---|---|
| Void Shadow | Black Pit Abyss | `#090B0E` | Endless ceiling voids, chasm depths |
| Masonry | Dwarrowdelf Slate | `#242830` | Colossal column forest, shattered paving |
| Ithildin / Magic | Starlight Mithril Blue | `#8EC8FF` | Doors of Durin glow, Gandalf staff crystal |
| Mazarbul Shaft | Cold Mountain Daylight | `#9CB4C9` | Solitary tomb sunbeam, Hollin twilight |
| Torch / Flame | Fellowship Torch Amber | `#F59B38` | Hand torches, localized warm key light |
| Balrog Abyss | Durin's Bane Inferno | `#FF3B08` | Fiery under-glow rising from the chasm |

#### Lighting, Atmosphere & Mood (Third Age)
- Extreme high-contrast chiaroscuro: **90% oppressive pitch darkness** broken only by tiny moving point lights (Gandalf's staff crystal `#8EC8FF`, hand torches `#F59B38`), one cold dusty shaft of daylight in Balin's Tomb (`#9CB4C9`), and finally a terrifying pulsing furnace-orange rim-glow (`#FF3B08`) flooding upward from the abyss as the Balrog approaches across the column grid.

### Production Design & Filming Lineage (Both Eras)
- ***Rings of Power* (Golden Age):** Ramsey Avery (Season 1 Production Designer, ~38,000 concept pieces across production), Kristian Milsted (Season 2 Production Designer) & Tina Jones (Set Decorator), Wētā FX (S1), The Yard VFX (S2 Khazad-dûm).
- ***LOTR* (Third Age):** Alan Lee & John Howe (conceptual art), Grant Major (Production Designer), Weta Workshop (forced-perspective Moria bigatures & Doors of Durin / Balrog sculptures), Weta Digital (CG column extensions, goblin swarm, Balrog flame/smoke).

### Iconic Camera Sightlines
1. **Golden Age Chasm Pan (RoP S1):** Sweeping dolly across a soaring stone suspension bridge bathed in angled mirror sunbeams, waterfalls plunging past terraced hanging gardens, and glowing forge lifts ascending in the distance.
2. **Doors of Durin Starlight Reveal (FOTR):** Symmetrical wide from across the black glass-like Sirannon pool as glowing blue-silver ithildin runes ignite across the sheer cliff face.
3. **Dwarrowdelf Illumination Beat (FOTR):** Crane pull-back from tiny Fellowship figures as Gandalf flares his staff, briefly unveiling row upon row of colossal geometric columns receding into infinity.
4. **Bridge of Khazad-dûm Standoff (FOTR):** Dramatic low-angle side profile across the slender un-railed stone arch—Gandalf's white-blue shield sphere clashing against the towering silhouetted fire-and-shadow Balrog over the glowing chasm.

### Hero Props & Modular 3D Assets
- **Golden Age (RoP):** Angled silver/crystal solar mirror rig, faceted gold-veined granite column & arch kit, mechanical chain-driven stone forge lift, terraced hanging-garden stone planters & cascading waterfall channels, Durin's faceted granite throne, glowing Mithril ore seam.
- **Third Age (LOTR):** Doors of Durin cliff portal (with emissive ithildin mask) + twin dead holly trees, fluted mega-column modular shaft/capital/broken-rubble kit, Balin's rune-carved white sarcophagus & *Book of Mazarbul*, narrow un-railed Bridge of Khazad-dûm arch (intact + fractured collapse segments), dwarven skeletons & rusted axes, goblin drums.

### Verified Reference URLs
- Dezeen — Ramsey Avery *Rings of Power* Architecture & Set Design Interview: https://www.dezeen.com/2022/09/16/rings-of-power-amazon-production-set-design-architecture-interview/
- Animation World Network — Ramsey Avery & *Rings of Power* Creative Fellowship: https://www.awn.com/vfxworld/massive-creative-fellowship-behind-lord-rings-rings-power
- Wētā FX — Our Work on *The Rings of Power*: https://www.wetafx.co.nz/articles/our-work-on-the-rings-of-power
- The Yard VFX — Behind the FX of *The Rings of Power* Season 2 (Khazad-dûm): http://theyard-vfx.com/2025/04/08/behind-the-fx-of-the-rings-of-power-season2/
- British Film Designers Guild — *Rings of Power* Season 2 (Kristian Milsted) Dossier PDF: https://awards.britishfilmdesigners.com/wp-content/uploads/2024/11/Rings-of-Power-S2_BFDG-d4d0c9877cd153beeb570580fe029770.pdf
- CultureSlate — How They Crafted the Sets of *The Rings of Power*: https://www.cultureslate.com/explained/this-is-how-they-crafted-the-sets-of-the-rings-of-power
- Wētā Workshop — The Doors of Durin Environment: https://www.wetanz.com/eu/the-doors-of-durin
- Wētā Workshop — Balrog in Moria: https://www.wetanz.com/eu/balrog-in-moria
- Wētā Workshop — Gandalf in Moria Art Print: https://www.wetanz.com/eu/gandalf-in-moria-art-print
- Wikipedia — Moria, Middle-earth: https://en.wikipedia.org/wiki/Moria,_Middle-earth
- Encyclopedia of Arda — Twenty-first Hall: https://www.encyclopedia-of-arda.com/t/twentyfirsthall.html
- Middle-earth Cinematic Universe Wiki — Moria: https://middle-earthcinematicuniverse.fandom.com/wiki/Moria

---

## 6. Caradhras, Misty Mountains & Mirrormere (Kheled-zâram)

**Canonical Names:** Misty Mountains (*Hithaeglir*), Caradhras (*Barazinbar*, "Redhorn"), Redhorn Pass, Celebdil (*Zirakzigil*), Fanuidhol (*Bundushathûr*), Dimrill Dale (*Azanulbizar* / *Nanduhirion*), Mirrormere (*Kheled-zâram*), Durin's Stone  
**Screen Appearances:** *The Fellowship of the Ring* (2001), *The Two Towers* (2002 — Zirakzigil summit)

### Architectural Silhouette & Massing
- **Caradhras & the Three Peaks:** Part of the 900-mile north-south alpine spine of the Misty Mountains. Caradhras rises as a cruel, razor-edged pyramidal horn streaked with **red-tinged dark rock** and perpetual whipping snow plumes tearing off its leeward crest.
- **Redhorn Pass Ledges:** Treacherous, narrow knife-edge snow ledges cut into sheer vertical glacial walls where travelers walk single-file above thousand-meter precipices under overhanging avalanche cornices.
- **Dimrill Dale (Azanulbizar):** Immediately outside the East-gate of Moria, a stark, glacier-scoured **barren marble-karst valley** riddled with deep limestone fissures, scree slopes, and steep descending steps (*Dimrill Stair*).
- **Mirrormere (Kheled-zâram):** Nestled in the lower shadow of Dimrill Dale—a deep, windless, **oval / axe-head-shaped glacial cirque tarn** feeding the Silverlode (*Kibil-nâla*). Its dark sapphire-black water remains eternally still like polished obsidian glass, miraculously reflecting the **Seven Stars of Durin's Crown** even in broad daylight.
- **Durin's Stone:** A weathered, cracked, rune-incised ancient Dwarven standing pillar beside the Mirrormere shore marking where Durin the Deathless first beheld the crown of stars.

### Scale, Elevation & Spatial Metrics
- **Alpine Peak Elevation:** Misty Mountain major horns (Caradhras / Celebdil / Fanuidhol) conceptually tower **~3,000–4,000 m (10,000–13,000+ ft)**; filming proxy **Mount Earnslaw (*Pikirakatahi*)** stands **2,830 m**, **Mount Owen** stands **1,875 m** (marble karst plateau), and **Lake Alta** sits in a glacial cirque at **~1,800 m** in the Remarkables.
- **Pass Scale:** Ledges barely 1–2 m wide flanked by 300–800 m near-vertical snow-choked drops.

### Materials & WebGPU PBR Specifications
- **Caradhras Alpine Schist:** Dark jagged red-iron-stained mountain slate (`albedo: #3B3334` with subtle reddish-iron strata `#5A3E3A`, `roughness: 0.78–0.90`, crisp fractured rock normal map).
- **Alpine Snow & Ice Cornices:** Wind-packed glistening snow (`albedo: #EBF2FA`, `roughness: 0.35–0.55`, micro-sparkle specular normal, pale cyan-blue subsurface scattering `#8BB8E0` in shadow troughs).
- **Dimrill Dale Marble Karst:** Pale weathered grey-white fissured limestone (`#9A9D9C`, `roughness: 0.75`, deep dark karst crevices `#262A2D`).
- **Mirrormere Water Shader:** Zero-wind planar reflection surface (`albedo: #07101C`, `roughness: 0.01`, `metalness: 0.15`, custom WebGPU celestial starfield/Durin's Crown reflection overlay blended cleanly with reflected mountain peaks regardless of sun altitude).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Alpine Snow | Glacial Crest White | `#ECF3FA` | Wind-blown snowdrifts, cornices, blizzard haze |
| Ice Shadow | Alpine Crevasse Blue | `#6A91B8` | Subsurface snow shadows, glacial ledges |
| Caradhras Rock | Redhorn Iron-Schist | `#473A3A` | Jagged exposed peak faces, cliff ridges |
| Dimrill Karst | Mount Owen Limestone | `#8E9394` | Barren rocky scree outside Moria's East-gate |
| Sacred Tarn | Mirrormere Deep Indigo | `#091526` | Windless star-reflecting alpine lake surface |
| Starlight Accent | Durin's Crown Silver | `#E8F4FF` | Reflected seven stars & alpine snow sparkle |

### Lighting, Atmosphere & Mood
- **Caradhras Blizzard:** High-energy, hostile alpine storm—whipping snow-plume particle ribbons streaming off razor ridges, dense directional whiteout fog (`#C8D6E5`), cold crisp ambient blue (`7500K–9000K`) with stark blinding sunlit breaks.
- **Dimrill Dale & Mirrormere:** Sudden emotional stillness after Moria's darkness—crisp, cold, high-altitude clear afternoon sun (`6000K`) glaring off pale marble karst, contrasting with the deep shadowed violet-indigo bowl of the Mirrormere where stars shimmer impossibly inside dark mirror water.

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee & John Howe (alpine peak concepts & Tolkien's own *Mirrormere* / *Durin's Stone* tradition), Weta Digital (blizzard snow-plume sims, avalanches, Zirakzigil digital spire & Mirrormere composites).
- **New Zealand Locations:**
  - **Mount Earnslaw (*Pikirakatahi*)** northwestern slopes (near Glenorchy, South Island) for Caradhras snowy pass aerials & ridges.
  - **Mount Owen** (Kahurangi National Park) for the barren, glacier-scoured marble karst of upper **Dimrill Dale** immediately outside Moria.
  - **Lake Alta & The Remarkables** (near Queenstown) for alpine glacial cirque landscapes and Dimrill Dale wide terrain.
  - **Mount Olympus** (Kahurangi National Park) for the jagged granite outcrops south of Rivendell (*crebain* hiding scene).

### Iconic Camera Sightlines
1. **The Ridges of the Misty Mountains (FOTR):** Iconic helicopter ridge-crest flyover revealing tiny silhouetted Fellowship figures single-file along a razor snow spine with clouds far below.
2. **Redhorn Blizzard Ledge:** Tight telephoto framing through driving horizontal snow particles as an avalanche cascades over an overhanging rock cornice.
3. **Collapse on the Karst of Dimrill Dale (FOTR):** Wide stark daylight shot of the grieving Fellowship scattered across pale fissured Mount Owen marble rock just outside Moria's dark tunnel mouth.
4. **Gaze into Kheled-zâram:** Steep downward POV reflection shot beside cracked **Durin's Stone**—jagged peaks inverted in black glass water with a crisp crown of seven stars gleaming around the viewer's silhouette.

### Hero Props & Modular 3D Assets
- Razor alpine mountain peaks (Caradhras red-streaked horn, Celebdil spire), wind-plume volumetric snow-ribbon emitters, overhanging snow cornice ledges, Mount Owen fissured marble-karst rock slabs, Moria East-gate rubble portal arch, oval cirque tarn water mesh with star-reflection shader, weathered rune-carved **Durin's Stone** obelisk, alpine boulder scree.

### Verified Reference URLs
- NZ Film Map — Mount Earnslaw (Caradhras): https://newzealandfilmmap.com/locations/earnslaw-caradhras/
- NZ Film Map — Mount Owen (Dimrill Dale): https://newzealandfilmmap.com/locations/mount-owen-dimrill-dale/
- NZ Dept. of Conservation — *Lord of the Rings* Locations (Mt. Owen & Mt. Olympus): https://www.doc.govt.nz/parks-and-recreation/places-to-go/lord-of-the-rings-locations/
- LOTR Fandom Wiki — Kheled-zâram (Mirrormere): https://lotr.fandom.com/wiki/Kheled-z%C3%A2ram
- Encyclopedia of Arda — Durin's Stone: https://www.encyclopedia-of-arda.com/d/durinsstone.html
- Away With Maja — NZ LOTR Filming Locations (Lake Alta / Remarkables): https://www.awaywithmaja.com/lord-of-the-rings-film-locations-visit-new-zealand/

---

## 7. Rivendell (Imladris)

**Canonical Names:** Rivendell (*Imladris*, "Deep Valley of the Cleft"), The Last Homely House East of the Sea, River Bruinen (Loudwater)  
**Screen Appearances:** *The Fellowship of the Ring* (2001), *The Return of the King* (2003), *The Hobbit: An Unexpected Journey* (2012)

### Architectural Silhouette & Massing
- **Hidden Waterfall Gorge:** Tucked secretly into a sheer, steep-walled **emerald chasm** on the western foothills of the Misty Mountains (inspired directly by J.R.R. Tolkien's 1911 hike through Switzerland's cliff-walled **Lauterbrunnen Valley**). Multiple silvery alpine waterfalls plunge hundreds of feet down mossy cliffs directly beside and beneath the buildings into the rushing **River Bruinen**.
- **Art Nouveau Organic Pavilions:** Rather than imposing heavy walls on nature, Alan Lee, Grant Major, and Dan Hennah drew heavily from **Art Nouveau** (specifically **Alphonse Mucha**'s flowing floral tendrils and organic Arts & Crafts / post-Ruskinian curves) so every pavilion looks like an **opening flower** grown naturally out of the living cliff and forest:
  - Asymmetrical terraced clusters of slender open-air gazebos, vaulted cloisters, curved timber-and-stone gables, sweeping leaf-like archways, and delicate arched stone footbridges spanning roaring rapids.
  - Low-pitched graceful flared eaves with delicate ornamental latticework, wrought-iron leaf scrollwork, and curved balconies cantilevered over mist-filled waterfalls.
- **Council of Elrond Stone Patio:** An open-air semicircular courtyard paved in warm interlocking cream-stone flagstones, ringed by curved carved benches, slender vine-ribbed stone pillars, and a central carved stone plinth (where Frodo places the One Ring), framed by golden autumn beech canopies and cascading falls beyond.
- **House of Elrond Interiors:** Airy open-arch chambers (Frodo's bedroom with sweeping lace-curtained leaf-arch windows, Hall of Fire, gallery housing the **Shards of Narsil** beneath a painting of Isildur & Sauron).

### Scale, Elevation & Spatial Metrics
- **Gorge Depth:** Sheer verdant cliffs descending **~120–250 m** to the winding Bruinen riverbed, with Elven pavilions terraced across ~50–80 m of vertical cliff shelves.
- **Weta Workshop 1:24 Bigature & Digital Rebuild:**
  - In *LOTR*, Weta Workshop constructed a massive **1:24 scale bigature** modeled straight from Alan Lee's paintings (Lee personally hand-painted and detailed the tiny pavilions and hand-carved miniature autumn trees).
  - In *The Hobbit*, Wētā FX rebuilt Rivendell entirely in 3D CG with expanded cliff waterfalls and daylight vistas.

### Materials & WebGPU PBR Specifications
- **Cream-Ivory Carved Limestone:** Warm pale sandstone/limestone (`albedo: #DFD5C0`, `roughness: 0.65–0.78`, fine Art Nouveau leaf-relief normal maps, subtle damp green moss along base edges).
- **Curved Warm Timber:** Bent and carved honey-cedar / walnut structural ribs and eaves (`#6B452B`, `roughness: 0.45–0.58`).
- **Patina Roofs & Leaf Filigree:** Aged copper-verdigris & muted bronze slate shingles (`#5C7368` / `#7C6A50`, `metalness: 0.45`, `roughness: 0.50`).
- **Autumn Golden Beech Foliage:** Translucent sunlit amber, russet, and gold leaves (`#D68C2E`, `#B85A24`, `#E5B84B`, strong backlit subsurface scattering).
- **Waterfall & Bruinen Rapids:** Layered translucent flowing water ribbons with animated UV foam noise (`#EBF6FA`) and volumetric mist plumes at plunge pools.

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Primary Stone | Imladris Cream Limestone | `#DFD5C0` | Pavilions, bridges, Council patio & plinth |
| Carved Timber | Elven Cedar Ribbing | `#6C462C` | Sweeping Art Nouveau arches, eaves, balconies |
| Autumn Canopy | Golden Beech Amber | `#D98D2B` | Defining autumn foliage across the cleft |
| Gorge Verdure | Kaitoke Moss Emerald | `#2C5234` | Temperate rainforest cliffs, wet fern walls |
| Water / Mist | Bruinen Silver-Cyan | `#B8D4DC` | Cascading waterfalls, river mist, twilight haze |
| Golden Twilight | Perpetual Sunset Peach | `#F5C78E` | Warm low-angle twilight key light & window glow |

### Lighting, Atmosphere & Mood
- **Signature Mood:** **Perpetual golden-hour autumn twilight**—reflecting the poignant fading of the Elves in Middle-earth. Low, warm honey-gold sun (`3400K–4000K`) raking diagonally across waterfalls and amber beech trees, softened by luminous cool-lavender/blue gorge shadow fill (`#6E7FA3`) and backlit mist halos rising from the Bruinen rapids. Warm glowing amber lanterns illuminate open archways at dusk.

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee (primary conceptual architect; hand-painted the miniature), Grant Major (Production Designer), Dan Hennah (Set Decorator — Academy Award winners), Weta Workshop (1:24 bigature), Wētā FX (full-CG rebuild for *The Hobbit*).
- **New Zealand Location:** **Kaitoke Regional Park** (Upper Hutt, near Wellington)—lush native temperate rainforest and the **Hutt River gorge** provided the live-action wooded paths, streams, and Elven sanctuary setting (a replica Elven archway stands on-site today).

### Iconic Camera Sightlines
1. **Cleft Valley Establishing Vista (FOTR):** Elevated wide overlooking the entire steep waterfall canyon—graceful cream-and-timber pavilions nestled amid blazing gold beech trees and twin silver cascades plunging into mist.
2. **Council of Elrond Semi-Circle:** Medium-wide tracking arc around the open-air stone patio and central Ring plinth, with golden autumn leaves drifting slowly across backlit waterfalls.
3. **Arched Bridge Over the Bruinen:** Low-angle romantic framing across a slender Art Nouveau stone footbridge silhouetted against glowing dusk water mist.
4. **Gallery of Narsil:** Soft interior daylight pouring through tall organic Mucha-style lancet arches onto the velvet-draped shards of Narsil and the mural of Sauron's defeat.

### Hero Props & Modular 3D Assets
- Art Nouveau leaf-arch pavilion modules (curved timber ribs + cream limestone bases), cantilevered curved balconies & wrought-iron tendril railings, slender arched stone bridges, Council of Elrond central carved stone Ring plinth & curved stone benches, tall Elven standing lanterns, Shards of Narsil pedestal & tapestry/mural, golden autumn beech hero trees, multi-tier cliff waterfall & plunge-pool mist emitters.

### Verified Reference URLs
- Wētā Workshop — Rivendell Environment: https://www.wetanz.com/us/rivendell-environment
- Wētā Workshop — Environments Hub: https://www.wetanz.com/us/shop/environments
- Wikipedia — Rivendell: https://en.wikipedia.org/wiki/Rivendell
- NZ Film Map — Kaitoke Regional Park (Rivendell): https://newzealandfilmmap.com/locations/kaitoke-rivendell/
- Middle-earth Cinematic Universe Wiki — Rivendell: https://tolkien-middle-earth-cinematic-universe.fandom.com/wiki/Rivendell

---

## 8. Lothlórien (Caras Galadhon)

**Canonical Names:** Lothlórien (*Lórien*, *Laurelindórenan*, "The Golden Wood"), Caras Galadhon ("City of the Trees" / "Fortress of Trees"), Cerin Amroth, Mirror of Galadriel, River Celebrant (Silverlode)  
**Screen Appearances:** *The Fellowship of the Ring* (2001)

### Architectural Silhouette & Massing
- **Zero Conventional Ground Buildings:** Built atop a great circular green mound ringed by a deep moat and earthen bank, Caras Galadhon replaces stone towers with **colossal living Mallorn (*mellyrn*) trees**—soaring silver-barked giants whose buttressed trunks act as cathedral columns.
- **Suspended Timber *Talans* (*Flets*):** Graceful, weightless multi-tiered **wooden platforms and pavilions** woven organically high among the upper branches, designed with ultra-slender, flowing Art Nouveau / birch-like filigree that appears grown rather than nailed:
  - Sweeping **spiral staircases** coiling seamlessly around gigantic silver trunks with curved vine-like balustrades.
  - Delicate vaulted wooden bowers, curved openwork **tracery screens**, translucent hanging banners, and fragile aerial footbridges linking neighboring Mallorn crowns.
  - **Highest *Talan* (Seat of Celeborn & Galadriel):** A luminous, vaulted oval canopy chamber high in the largest central Mallorn, crowned by delicate white-silver arching ribs and bathed in radiant silver-white glow.
- **Glade of the Mirror of Galadriel:** A secluded terraced stone garden hollow tucked beneath the roots of Caras Galadhon, fed by a pure hillside spring and centered on a **sculpted silver water basin** resting on a sinuous, tree-carved pedestal framed by curving stone stairs and overhanging willow/mallorn boughs.

### Scale, Elevation & Spatial Metrics
- **Mallorn Tree Scale:** Colossal trunks **5–10 m in diameter** at their flared root skirts, towering **60–100+ m (200–330+ ft)** into the moonlit canopy, with residential *talans* suspended **25–65 m** above the forest floor.
- **Weta Workshop 1:12 Bigature & Practical Trees:**
  - Primary architectural miniature of Caras Galadhon constructed at **1:12 scale**, featuring **acid-etched tin tracery screens** and intricate wax-molded Art Nouveau railings soaring several feet high on stage.
  - Full-scale foreground shoots utilized **8-meter-tall partial practical Mallorn tree trunks** built on studio stages and seamlessly extended upward via miniatures and Weta Digital compositing.

### Materials & WebGPU PBR Specifications
- **Mallorn Silver Bark:** Smooth, luminous pale silver-grey bark resembling giant beech/birch (`albedo: #B4BEC6`, `roughness: 0.58–0.70`, fine horizontal lenticel normal map, gentle pale-blue Fresnel rim glow under moonlight).
- **Mallorn Autumn-Gold & Moonlit Foliage:** Golden-amber leaves by day (`#D9B04C`), shifting to ethereal translucent pale silver-gold & moonlit cyan-blue at night (`#8CB2C9` backlit with subtle pale-gold edge warmth).
- **Elven Filigree Timber & Acid-Etched Tracery:** Pale bleached birch/silver-washed timber (`#CBD3D8`, `roughness: 0.45`) and delicate metallic silver-tin latticework (`#DCE4EC`, `metalness: 0.72`, `roughness: 0.28`, alpha-cutout filigree masks).
- **Glowing Elven Lanterns:** Hanging teardrop/blossom glass-and-silver lanterns radiating warm pearlescent gold-white light (`emissive: #FFE9B8` with soft wide bloom halo).
- **Mirror of Galadriel:** Hammered burnished silver basin (`#E4EBF2`, `metalness: 0.96`, `roughness: 0.10`) holding a glossy enchanted water shader (`roughness: 0.01`, animated radial ripple + vision-reveal mask).

### Color Palette (Hex)
| Role | Name | Hex | Usage |
|---|---|---|---|
| Night Canopy Sky | Galadhrim Deep Indigo | `#0B1A2E` | Deep moonlit forest void & atmospheric fog |
| Moonlight Fill | Ethereal Silver-Cyan | `#5D8FB8` | Dominant nocturnal volumetric moonlight & bark rim |
| Mallorn Bark | Silver-Birch Trunk | `#B6C2CC` | Colossal smooth trunks, pale spiral stair pillars |
| Daytime Foliage | Golden Wood Mallorn | `#D8AE48` | Daytime Lothlórien canopy & drifting golden leaves |
| Elven Lanterns | Star-Blossom Warm Glow | `#FFEBC2` | Suspended talan lanterns, warm welcoming contrast |
| Magic / Nenya | Luminous White Bloom | `#F0F8FF` | Galadriel's presence, Mirror shimmer, soft halation |

### Lighting, Atmosphere & Mood
- **Nocturnal Caras Galadhon (Iconic Film Look):** Dreamlike, timeless, softly diffused **moonlit blue-silver bloom** (`#5D8FB8` cool key + soft post-processing halation/Pro-Mist glow effect reminiscent of cinematographer Andrew Lesnie's ethereal diffusion). Hundreds of warm pinprick star-lanterns (`#FFEBC2`) float across tiered canopy heights like constellations anchored in the mist, creating extraordinary depth cues through layered cyan atmospheric haze.
- **Daytime Golden Wood (Arrival & Departure):** Soft sunlit pale-gold canopy glow filtering through towering beech/mallorn groves onto grassy *elanor* and *niphredil* wildflower carpets along the Silverlode/Anduin riverbanks.

### Production Design & Filming Lineage
- **Designers & Studios:** Alan Lee (primary Elven conceptual design), Gus Hunter (iconic *Lothlórien* concept paintings visualizing the lantern-lit arrival), Grant Major (Production Designer), Weta Workshop (1:12 Caras Galadhon bigature with acid-etched tin tracery & wax-molded Art Nouveau architecture; 8 m practical tree trunks).
- **New Zealand Locations:** Native New Zealand beech forests around **Paradise** and **Glenorchy** (head of Lake Wakatipu, Otago) for the woodland approach and sweeping valley atmosphere; **Fernside** (Wairarapa region) for river-edge/glade departure sequences.

### Iconic Camera Sightlines
1. **First Sight of Caras Galadhon at Night (FOTR):** Slow upward crane tilt from the dark woodland floor revealing colossal glowing silver Mallorn trunks soaring into deep indigo mist, studded with hundreds of twinkling golden lanterns and spiraling timber stairs.
2. **Spiral Ascent to the Great *Talan*:** Sweeping curved dolly climbing beside a delicate Art Nouveau timber staircase wrapping around a silver-barked giant.
3. **Pavilion of Celeborn & Galadriel:** Ethereal wide symmetrical shot framed by slender white-silver ribbed arches as luminous white-gold light pours down from the vaulted treetop hall.
4. **Glade of the Mirror of Galadriel:** Intimate misty low-angle shot down mossy curving stone steps toward the silver pedestal basin glowing faintly beneath overhanging silver boughs.

### Hero Props & Modular 3D Assets
- Colossal silver-barked Mallorn hero trunks (flared root buttresses + towering canopy branches), modular *talan*/*flet* curved timber platforms, trunk-hugging spiral staircases with Art Nouveau balustrades, acid-etched silver-tin tracery arch screens, suspended teardrop/blossom Elven lanterns (with point-light + bloom emissive), swan-prowed Elven riverboats (Anduin departure), sculpted silver **Mirror of Galadriel** basin & tree-carved pedestal, *elanor* (golden) & *niphredil* (white) star-flower ground scatter.

### Verified Reference URLs
- Wētā Workshop — *Lothlórien* Fine Art Print (Gus Hunter): https://www.wetanz.com/us/lothlorien
- Middle-earth Cinematic Universe Wiki — Lothlórien: https://middle-earthcinematicuniverse.fandom.com/wiki/Lothl%C3%B3rien
- Wikipedia — Architecture in Middle-earth: https://en.wikipedia.org/wiki/Architecture_in_Middle-earth
- Wikipedia — Production of *The Lord of the Rings* (Bigatures): https://en.wikipedia.org/wiki/Production_of_The_Lord_of_the_Rings_film_series

---


---

# Group C — Lindon, Grey Havens, Eregion, Eriador, Shire, Wilderland, Erebor & Rhûn

# Middle-earth 3D WebGPU World & Cinema Reference Bible — Group C
## Lindon, Eregion, Eriador, The Shire, Wilderland, Erebor & Rhûn

**Scope:** Unified visual, architectural, material, lighting, and 3D modeling reference covering **Peter Jackson's *The Lord of the Rings* (2001–2003) & *The Hobbit* (2012–2014)** and **Amazon Prime's *The Lord of the Rings: The Rings of Power* (Seasons 1 & 2, 2022–2024)**.  
**Key Creative Lineage:** Alan Lee & John Howe (conceptual design), Grant Major (*LOTR* Production Designer), Dan Hennah (*The Hobbit* Production Designer), Wētā Workshop & Wētā FX, Ramsey Avery (*RoP* S1 Production Designer), Kristian Milsted (*RoP* S2 Production Designer), Tina Jones (*RoP* S2 Set Decorator), DNEG & Jason Smith (*RoP* S2 VFX).

---

## Quick Master Comparison Matrix

| # | Location | Screen Sources | Core Architectural Language | Primary Biome / Terrain | Signature Palette (Hex) |
|---|---|---|---|---|---|
| 1 | **Lindon & The Grey Havens (Mithlond)** | *RoP* S1/S2; *LOTR: ROTK* | Second Age golden-forest Art Nouveau colonnades & living-tree vaults (*RoP*); Third Age curved white-stone quays & fluted sea-towers (*ROTK*) | Coastal golden beech/mallorn cliffs & misty Gulf of Lhûn harbor | `#E8B84B`, `#EAE6DC`, `#6A7E8A`, `#3C5E47`, `#F3C87B` |
| 2 | **Eregion (Ost-in-Edhil)** | *RoP* S1/S2 | Monumental Noldorin statement masonry, domed Celebrimbor forge tower, soaring Romanesque-Elven river aqueduct, bronze/verdigris filigree (+ S2 siege ruin) | Pine-clad foothills at Sirannon/Glanduin river confluence | `#DDD7C9`, `#A8824A`, `#4E7B6E`, `#354C3B`, `#C85A24` |
| 3 | **The Shire & Hobbiton** | *LOTR: FOTR/ROTK*; *The Hobbit* | Earth-sheltered turf-roofed *smials* with circular painted doors, English vernacular timber/thatch mill, double-arch stone bridge | Emerald pastoral rolling hills (Matamata, Waikato NZ) | `#4B7F3A`, `#2E5E3E`, `#C78A3B`, `#B89F7D`, `#E8A85A` |
| 4 | **Bree & Weathertop (Amon Sûl)** | *LOTR: FOTR* | Muddy rain-slicked half-timbered medieval frontier town & sprawling hillside inn; conical hill crowned by shattered Arnorian cyclopean watchtower ring | Damp hedged hill-village; windswept limestone karst summit (Port Waikato NZ) | `#3A342E`, `#5B4636`, `#6F7478`, `#3E4F3D`, `#D47A2A` |
| 5 | **Erebor (The Lonely Mountain) & Dale** | *The Hobbit: AUJ / DOS / BOTFA* | Colossal geometric Dwarven monolith facade, twin king statues, vaulted gold-pillared Hall of Kings; Romanesque terraced stone merchant city in southern vale | Solitary volcanic-profile snowy mountain peak & glacial river valley | `#495252`, `#2A3634`, `#D9A438`, `#8C7A6B`, `#B7C4CC` |
| 6 | **Lake-town (Esgaroth)** | *The Hobbit: DOS / BOTFA* | Precarious timber pile-dwelling stilt city, narrow plank canals, leaning medieval gables, iron sluice gate & Master's hall beneath Erebor's shadow | Freezing misty alpine lake (Long Lake) & timber pilings | `#5B4C41`, `#7B7066`, `#4E626E`, `#8B4D2E`, `#DCE5EA` |
| 7 | **Mirkwood & Thranduil's Halls (Felegoth)** | *The Hobbit: DOS / BOTFA* | Suffocating twisted spider-webbed forest; subterranean Woodland Realm palace carved from honeycombed rock & petrified tree roots, amber lantern caverns, waterfall gates | Corrupted dark primeval forest & subterranean river caverns | `#1A241B`, `#3A2F2A`, `#5C646B`, `#D98A2B`, `#8AB4BD` |
| 8 | **Rhûn (Stoor Canyon & Caras Gaer)** | *RoP* S2 | Carved sandstone cliff-oasis adobe dwellings with rope bridges & reed shades (Stoors); brutalist megalithic stone spire citadel (Caras Gaer) | Crimson/ochre volcanic desert mesas & slot canyons (Tenerife) | `#B55835`, `#D4955A`, `#5B7344`, `#3B3A3D`, `#C9BFA8` |

---

## 1. Lindon & The Grey Havens (Mithlond)

### 1.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Rings of Power* S1 & S2 (High King Gil-galad's royal glades in Lindon; Círdan the Shipwright's Mithlond shipyard in S2) and *The Lord of the Rings: The Return of the King* (Frodo, Bilbo, Gandalf, Galadriel, and Elrond's departure from the Grey Havens).
- **Design Leads:** Ramsey Avery (*RoP* S1 Production Designer — interviewed in *Dezeen* on blurring organic nature and Art Nouveau Elven craft), Kristian Milsted (*RoP* S2 Production Designer — 110+ practical UK sets including Círdan's timber boathouse and rejuvenated Great Tree), Alan Lee & Grant Major (*LOTR: ROTK* conceptual & production design), Wētā Workshop (massive Mithlond "bigature" harbor miniature composited with Wellington greenscreen piers).
- **Thematic Contrast:** Second Age Lindon (*RoP*) depicts the zenith of High Elven glory — luminous, perpetually autumnal golden woodlands and living-tree sanctuaries (temporarily blighted to skeletal grey-black in S2 before the Three Rings restore its golden foliage). Third Age Grey Havens (*ROTK*) depicts solemn maritime departure — mist-shrouded, salt-weathered white-stone quays tapering gently into the western sea.

### 1.2 Architectural Silhouette & Massing
- **Lindon (*RoP*):** Open-air ceremonial glades ringed by towering golden-canopy trees whose living trunks seamlessly merge into fluted pale-limestone pilasters and pointed Art Nouveau whiplash arches. Delicate open-tracery gazebos, curved stepped stone daises, sunken reflective pools, and sweeping coastal cliffs dropping to the Gulf of Lhûn. Tree-corridor pathways feature carved botanical motifs integrated into living bark and illuminated by low ground lanterns.
- **Círdan's Shipyard / Mithlond (*RoP* S2):** Organic coastal boathouses growing out of sea-cliffs and ancient littoral timberland. Sweeping curved timber rib-vaults echoing overturned ship hulls, nautilus spirals, and breaking wave crests.
- **Grey Havens (*LOTR: ROTK*):** Sweeping crescent harbor embraced by tiered white-stone seawalls and stepped amphitheater-like quays. Slender, fluted sea-towers and arched maritime colonnades punctuate cliff ledges; gentle stone ramps descend to calm harbor water, framing a monumental open sea-gate toward the western horizon. Zero harsh 90-degree corners; every parapet flows in continuous S-curves matching the swan-prowed White Ship.

### 1.3 Materials & PBR Surface Spec (WebGPU)
- **Pale Elven Limestone / Marble:** Fine-grained warm ivory limestone (`#EAE6DC`) in Lindon; salt-washed cooler alabaster-grey (`#D4D8D9`) at Mithlond. Roughness `0.42–0.58`, subtle wind-eroded pitting in normal map, delicate metallic gold leaf (`#C8A24A`, metallic `0.85`, roughness `0.28`) inlaid in Art Nouveau botanical relief veins.
- **Golden Foliage Canopy (Mallorn / Golden Beech):** Transmissive double-sided leaf cards (`#E8B84B` to `#C77A22`) with subsurface scattering (SSS) glow when backlit; in S2 blighted state, shift albedo to necrotic charcoal-ash (`#332F2C`) with veins of black rot.
- **Weathered Maritime Timber (Círdan's Boathouse & Swan Ship):** Steam-bent pale ash/silvered cedar (`#9B8F7E` / `#EAE3D5` painted hull) with curved organic wood grain, roughness `0.55–0.70`, damp waterline darkening (`roughness 0.18`).
- **Gulf of Lhûn Water:** Calm specular mirror in harbor coves transitioning to low rolling swells; deep blue-grey absorption (`#2A4352`), Fresnel sky/sunset reflection.

### 1.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Primary Golden Canopy | `#E8B84B` | Sunlit Lindon autumn leaves, backlit SSS foliage |
| Warm Ivory Limestone | `#EAE6DC` | Lindon colonnades, carved archways, ceremonial plinths |
| Misty Sea-Stone | `#C7CED1` | Grey Havens *ROTK* quays, fluted towers, seawalls |
| Deep Coastal Pine / Moss | `#3C5E47` | Understory ferns, cliffside evergreens, mossy mortar |
| Gulf Slate Water | `#5A7280` | Overcast harbor water & coastal mist shadow |
| Western Horizon Gold | `#F3C87B` | *ROTK* sunset sea-glitter & ethereal farewell rim light |
| S2 Blight Accent (Alt) | `#2F2B29` | Dying Great Tree bark & corrupted leaf fall |

### 1.5 Scale, Elevation & Spatial Footprint
- **Lindon Glade Precinct:** ~220 m × 180 m terraced coastal plateau perched 45–80 m above the western ocean cliffs; colossal Great Tree stands ~55–65 m tall with a 30 m crown spread.
- **Grey Havens Harbor:** ~600 m wide crescent bay; primary curved departure pier extends ~95 m into the Gulf of Lhûn; cliffside fluted watchtowers rise 35–50 m above sea level; White Ship measures ~32 m LOA with 24 m curved swan-wing mast/sail silhouette.

### 1.6 Lighting, Atmosphere & Moods
- **Lindon Golden Noon (*RoP*):** High warm key (`5200 K`) filtering through translucent golden foliage, generating dappled amber-gold caustics across white stone; soft coastal turquoise ambient fill (`#8BB0C4`); drifting golden leaf particles and subtle atmospheric god-rays.
- **Lindon Twilight / S2 Blight (*RoP*):** Cool steel-blue ambient (`7500 K`), low drifting ground mist, warm point-source ground lanterns (`2600 K`) along carved tree corridors.
- **Grey Havens Farewell (*ROTK*):** Low western golden-hour sun (`3200 K`) breaking through pearlescent silver-lavender sea mist (`#B8C4CC`), heavy volumetric horizon bloom, mirror-like golden sun-path across calm water.

### 1.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *High Aerial Reveal (Lindon):* Sweeping over emerald-and-gold cliff forests toward sunlit limestone colonnades framing the endless western sea.
  2. *Great Tree Low-Angle:* Looking straight up living vaulted branches merging into Art Nouveau stone ribs, golden leaves drifting down through god-rays.
  3. *Grey Havens Pier Departure (ROTK):* Over-the-shoulder low tracking shot down the curved white-stone quay toward the moored swan-prowed White Ship silhouetted against blinding golden mist.
- **Hero Props:** The Great Golden Tree of Lindon (healthy & blighted variants), Art Nouveau open-tracery Elven pavilions, carved floral marble benches & pedestal braziers, Círdan's steam-bent boatbuilding ribs & woodworking benches, the White Swan-Prowed Ship (billowing cream sails, carved figurehead, silver-chased lanterns), coastal fluted lighthouse spires.

### 1.8 Verified Reference URLs
- [Tolkien Gateway — Lindon](https://tolkiengateway.net/wiki/Lindon)
- [Tolkien Gateway — Grey Havens](https://tolkiengateway.net/wiki/Grey_Havens)
- [LOTR Fandom Wiki — Lindon](https://lotr.fandom.com/wiki/Lindon)
- [LOTR Fandom Wiki — Grey Havens](https://lotr.fandom.com/wiki/Grey_Havens)
- [Dezeen — Ramsey Avery Interview on Rings of Power Production Design](https://www.dezeen.com/2022/09/16/rings-of-power-amazon-production-set-design-architecture-interview/)
- [Ramsey Avery Design — The Rings of Power Portfolio](https://www.ramseyaverydesign.com/work/the-lord-of-the-rings-the-rings-of-power)
- [BFDG — Rings of Power Season 2 Production Design Dossier (Kristian Milsted PDF)](https://awards.britishfilmdesigners.com/wp-content/uploads/2024/11/Rings-of-Power-S2_BFDG-d4d0c9877cd153beeb570580fe029770.pdf)
- [Wētā Workshop — Grey Havens Environment Miniature](https://www.wetanz.com/us/grey-havens)
- [Rings of Power World — Grey Havens](https://ringsofpowerworld.com/places/grey-havens)
- [ArtStation — Rings of Power Elven Concept Art (Lindon/Númenor)](https://www.artstation.com/artwork/9N9GAq)

---

## 2. Eregion (Ost-in-Edhil)

### 2.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Rings of Power* Seasons 1 & 2 (capital city of the Gwaith-i-Mírdain jewel-smiths led by Celebrimbor; S1 peaceful craft metropolis & tower construction with Khazad-dûm Dwarves; S2 Annatar's deception, forging of the Nine & Seven, and the cataclysmic Siege of Eregion in S2 Ep. 6–8).
- **Design Leads:** Ramsey Avery (S1 foundational "statement architecture" of Elven metallurgical pride), Kristian Milsted & Tina Jones (S2 massively expanded city, defensive curtain walls, Celebrimbor's "temple for Elven craftsmanship" inspired conceptually by the Manhattan Project), Wētā Workshop Design Studio (forge/armor concepts), DNEG (VFX Supervisor Greg Butler & overall VFX Supervisor Jason Smith — 900+ siege shots, procedural Houdini masonry fracture, river/dam water simulation, brass/bronze/copper/verdigris look-dev).

### 2.2 Architectural Silhouette & Massing
- **Macro Layout:** Built along a dramatic river valley (confluence of the Sirannon and Glanduin) framed by evergreen pine foothills and distant Misty Mountains peaks. Terraced hillside residential & workshop quarters cascade down toward broad neoclassical stone plazas.
- **Hero Landmark 1 — Celebrimbor's Forge Tower:** A soaring, cylindrical-to-octagonal domed stone tower crowned with delicate bronze-ribbed lantern filigree and open lattice arches, perched prominently right beside the river chasm. Inside: a monumental cathedral-like circular rotunda with soaring vaults, intersecting geometric brass/gold astrolabe-like rings, massive pressure-forge bellows/furnace (Dwarven-Elven engineering fusion), and tall arched lancet windows overlooking the entire city.
- **Hero Landmark 2 — Arched River-Bridge Aqueduct:** A sweeping multi-tiered pale-stone arched bridge and water aqueduct spanning the river gorge directly adjacent to Celebrimbor's tower — slender Romanesque-Elven semicircular arches carrying both a monumental civic roadway and elevated water channels feeding the cooling pools and workshops.
- **S2 Siege Transformation:** Heavy, newly erected outer ashlar curtain walls ringing the city perimeter; dammed upstream river redirected into dry mud-churned beds and defensive moats; shattered masonry breaches, smoldering siege towers, wooden trebuchet fireballs, and collapsed aqueduct arches.

### 2.3 Materials & PBR Surface Spec (WebGPU)
- **Dressed Pale Ashlar Limestone:** Clean, geometrically precise warm sandstone-limestone blocks (`#DDD7C9`), roughness `0.48–0.62`, crisp mortar joints, subtle gold/mineral veining inside the Forge Tower.
- **Metallurgical Accents (Brass, Bronze, Copper & Verdigris):** Signature Eregion material triad (documented by DNEG/Jason Smith in *befores & afters*) — burnished bronze filigree (`#A8824A`, metallic `0.90`, roughness `0.26`), aged copper roof panels (`#8D5A3C`), and oxidized verdigris-green dome patina (`#4E7B6E`, metallic `0.35`, roughness `0.62`).
- **Dwarven-Built Forge Foundations:** Heavier interlocking dark granite/basalt base blocks (`#5C5A57`, roughness `0.72`) beneath the soaring Elven white-stone upper shaft.
- **Siege Scorch & Ash Overlay (S2 State):** Vertex-blended soot blackening (`#231F1E`, roughness `0.90`), glowing ember cracks (`#FF5E1A`, emissive), churned wet river mud (`#3B3026`, roughness `0.25`).

### 2.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Pale Ashlar Limestone | `#DDD7C9` | City walls, aqueduct arches, tower masonry |
| Burnished Bronze / Brass | `#A8824A` | Dome ribs, forge mechanisms, ornamental filigree |
| Oxidized Verdigris Patina | `#4E7B6E` | Domed roofs, weathered copper gutters & statues |
| Eregion Pine Foothills | `#354C3B` | Surrounding conifer ridges & holly groves |
| River Turquoise-Slate | `#4B6E78` | Glanduin/Sirannon rushing water & cascades |
| S2 Siege Fire & Ember | `#C85A24` | Trebuchet impacts, burning workshops, forge glow |
| S2 Overcast Ash Smoke | `#525054` | Sun-blocking battle pall shielding Orc armies |

### 2.5 Scale, Elevation & Spatial Footprint
- **City Footprint:** ~900 m × 650 m across river terraces; outer S2 defensive wall circumference ~1.8 km, wall height ~16–20 m with crenelated walkways.
- **Celebrimbor's Forge Tower:** ~75–85 m tall from riverbed foundation to bronze dome finial; main interior forge rotunda ~28 m diameter × 34 m ceiling height.
- **Arched River-Bridge Aqueduct:** ~180 m span across the river valley, 28–35 m above water level, pier spacing ~18 m.

### 2.6 Lighting, Atmosphere & Moods
- **S1 / Annatar's Illusion (Golden Peace):** Crisp Mediterranean alpine daylight (`5600 K`), clear azure sky (`#7BAAD0`), warm sun-raked limestone facades, sparkling river mist, warm golden furnace bounce inside the open-windowed Forge Tower.
- **S2 Siege of Eregion (Ash & Fire):** Heavy overcast charcoal-grey smoke canopy (`6200 K` dim diffuse ambient — deliberately blocking direct sun so Adar's Orc army can fight), pierced by intense orange-crimson fireball explosions (`2100 K`), flickering torchlight along walls, drifting ash embers, and steam rising from quenched ruins.

### 2.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Classic Establishing Vista:* Elevated 3/4 wide shot from the pine-clad southern ridge framing the arched river-bridge aqueduct in the foreground, Celebrimbor's domed bronze-and-limestone Forge Tower rising left-of-center, and the Misty Mountains towering behind.
  2. *Forge Window Reveal (S2 Ep. 6 Illusion Shift):* Interior wide looking through tall arched traceried windows as sunlit golden Eregion dissolves into smoke, flame, and falling masonry.
  3. *Dry Riverbed Siege Assault:* Low-angle looking up the massive outer stone wall from the dammed, mud-slicked riverbed as trebuchet projectiles arc overhead.
- **Hero Props:** Celebrimbor's central anvil & rotating brass-ring mithril furnace, geometric Elven astrolabe/smelting crucibles, Noldorin smithing tongs/hammers/gem-cutting tables, ornate bronze wall sconces, Elven siege banners (teal/silver/gold), S2 Orc wooden rolling battering rams ("Ravager") & counterweight trebuchets, shattered aqueduct masonry blocks.

### 2.8 Verified Reference URLs
- [Tolkien Gateway — Ost-in-Edhil](https://tolkiengateway.net/wiki/Ost-in-Edhil)
- [LOTR Fandom Wiki — Ost-in-Edhil](https://lotr.fandom.com/wiki/Ost-in-Edhil)
- [befores & afters — How DNEG Crafted the Eregion Battle in RoP S2](https://beforesandafters.com/2024/12/23/how-dneg-crafted-the-troll-and-the-eregion-battle-in-s2-of-the-rings-of-power/)
- [befores & afters — Rings of Power Eregion Siege VFX & Look-Dev](https://beforesandafters.com/2024/10/04/mike-ehrmantraut-from-breaking-bad-was-the-inspiration-for-the-hill-troll-in-the-rings-of-power-siege/)
- [Wētā Workshop Design Studio ArtStation — Eregion / RoP Concepts](https://wetaworkshopdesignstudio.artstation.com/projects/KevVVx)
- [BFDG — Rings of Power Season 2 Production Design Dossier (PDF)](https://awards.britishfilmdesigners.com/wp-content/uploads/2024/11/Rings-of-Power-S2_BFDG-d4d0c9877cd153beeb570580fe029770.pdf)
- [Rings of Power World — Eregion](https://ringsofpowerworld.com/places/eregion)
- [ArtStation — Eregion / Rings of Power Concept Artwork](https://www.artstation.com/artwork/4X4kLn)

---

## 3. The Shire & Hobbiton

### 3.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Lord of the Rings: The Fellowship of the Ring* & *The Return of the King*; *The Hobbit: An Unexpected Journey* & *The Battle of the Five Armies*.
- **Design Leads:** Alan Lee (illustrative rustic folklore blueprint & set decorator), John Howe (Bag End concepts & spatial layout), Grant Major (*LOTR* Production Designer — double-arch stone bridge, Mill, forced-perspective scale engineering), Dan Hennah & Ra Vincent (*The Hobbit* permanent rebuild of 44 Hobbit holes & Bagshot Row).
- **Filming Location:** Alexander Family Sheep Farm, Matamata (Waikato, New Zealand) — originally built with 37 temporary facades (planted 1 full year prior to filming for organic overgrowth), permanently reconstructed in timber, brick, stone, and reinforced plaster for *The Hobbit*.

### 3.2 Architectural Silhouette & Massing
- **Terrain & Settlement Fabric:** Gently rolling, manicured emerald pastures bisected by winding dirt lanes, dry-stone retaining walls, split-hazel fences, and *The Water* (tranquil stream/pond). Every dwelling is earth-sheltered (*smials*) carved directly into hill flanks so turfed grass roofs and blooming flowerbeds erase the hard boundary between building and hill.
- **Bag End (Top of The Hill):** Crowns the highest knoll beneath a massive spreading oak/pine tree. Asymmetrical multi-terrace brickwork retaining walls, stacked red-brick chimneys poking out of turf, stone entry steps, arched brick portal framing the iconic circular painted green door, flanked by circular bullseye and mullioned eyebrow windows.
- **Village & Valley Anchor Landmarks:** The sweeping **Party Tree** overlooking the broad meadow of the Party Field; the **Double-Arch Stone Bridge** spanning The Water; the multi-story **Hobbiton Mill** (stone lower story, timber-framed upper granary, wooden waterwheel, steep shingle roof); and **The Green Dragon Inn** across the pond (low-slung stone & plaster tavern with heavy timber trusses and thatched roof).

### 3.3 Materials & PBR Surface Spec (WebGPU)
- **Turf & Meadow Grass:** Lush vibrant emerald-clover pasture (`#4B7F3A` to `#679436`), rough matte specular (`roughness 0.85`), wind-animated blade instancing dotted with daisies, buttercups, and manicured cottage-garden flowerbeds.
- **Painted Smial Doors & Trim:** Semi-gloss weathered exterior wood paint (`roughness 0.35–0.48`) — Bag End's iconic sage/forest green (`#2E5E3E`), plus village neighbors in ochre yellow (`#D4A23C`), dusty blue (`#567890`), brick red (`#944332`), and warm plum. Centered highly polished brass doorknob (`#D4AF37`, metallic `0.95`, roughness `0.18`) and black wrought-iron strap hinges (`#282828`, metallic `0.85`, roughness `0.55`).
- **Rustic Masonry & Brick:** Hand-molded weathered terracotta brick arches (`#9A5640`, roughness `0.82`), moss-chinked river-stone dry walls (`#7D7A72`, roughness `0.88`), cream lime-washed mud-plaster facades (`#E5DCCB`).
- **Aged Oak Timber & Thatch:** Curved hand-hewn oak lintels and half-timbering (`#5C432D`, roughness `0.78`), thick layered reed/straw thatch (`#8C7B5B`, roughness `0.95`) with mossy roof ridges.

### 3.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Emerald Pasture | `#4B7F3A` | Rolling hills, turf roofs, hedgerows |
| Bag End Door Green | `#2E5E3E` | Iconic circular front door & window frames |
| Warm Ochre / Thatch | `#C78A3B` | Secondary doors, ripe wheat, golden afternoon thatch |
| Aged Brick & Cob | `#9A5640` | Bag End entry arch, chimneys, garden paths |
| Lime Plaster / Stone | `#DDD3BE` | Smial recessed facades, bridge masonry, Green Dragon |
| Golden Sunset Haze | `#E8A85A` | Warm evening sunlight, glowing window panes |
| Polished Brass Accent | `#D4AF37` | Centered door knobs, mail slots, lanterns |

### 3.5 Scale, Elevation & Spatial Footprint
- **Hobbiton Valley Footprint:** ~450 m × 350 m from the Green Dragon pond up the winding Hill road to Bag End. Elevation rise ~35–42 m from The Water to Bag End's oak crest.
- **Forced-Perspective Human-vs-Hobbit Scale:** Standard Hobbit doors built at **~60% to 90% scale** (~1.35 m–1.55 m diameter for Hobbit-scale facades; ~1.85 m for Gandalf forced-perspective shots). Bag End's facade spans ~18 m across the terraced brow of the hill.
- **Party Tree:** ~22 m tall monumental spreading Monterey pine / oak canopy (~28 m crown width); Double-Arch Stone Bridge spans ~14 m across The Water.

### 3.6 Lighting, Atmosphere & Moods
- **Idyllic Morning (*FOTR* Opening):** Clear crisp spring sunlight (`5400 K`), light valley ground mist hovering over The Water, sparkling dew on pastures, soft sky bounce (`#A6CBE8`).
- **Amber Golden Hour (*Bilbo's Porch / Party Night*):** Low raking warm sunlight (`3100 K`), golden volumetric haze (`#E8A85A`) catching pipe smoke and garden dust motes; at dusk, warm glowing amber mullioned windows (`2400 K`) and strings of festive paper lanterns encircling the Party Field.

### 3.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Across The Water:* Low tripod view from the Green Dragon shoreline across the mirror-like pond, framing the Double-Arch Stone Bridge, Hobbiton Mill, and tiered smials climbing up to Bag End under the Party Tree.
  2. *Bag End Gate Front-3/4:* Intimate eye-level (1.1 m Hobbit camera height) looking through the wooden wicket gate up stone steps to the round green door, brick arch, and overhanging garden roses.
  3. *Gandalf's Cart Lane:* Sunken hedgerow lane framing a distant sunlit patchwork of emerald pastures and distant blue hills.
- **Hero Props:** Bag End's circular green door with central brass knob, "No Admittance Except on Party Business" wooden stake sign, Bilbo's oak garden bench & smoking pipe, wooden wheelbarrows & oversized pumpkins, Gandalf's fireworks wagon, ceramic honey jars & terracotta flowerpots, wicker fences & rustic clotheslines, wooden waterwheel at the Mill, Green Dragon tavern sign.

### 3.8 Verified Reference URLs
- [Tolkien Gateway — Hobbiton](https://tolkiengateway.net/wiki/Hobbiton)
- [LOTR Fandom Wiki — Hobbiton](https://lotr.fandom.com/wiki/Hobbiton)
- [Wikipedia — Hobbiton Movie Set](https://en.wikipedia.org/wiki/Hobbiton_Movie_Set)
- [Wētā Workshop — Bag End Environment Miniature](https://www.wetanz.com/us/bag-end)
- [TheOneRing.net — Wētā Bag End Environment Reference](https://newboards.theonering.net/threads/pre-order-weta-bag-end-environment.248182/)

---

## 4. Bree & Weathertop (Amon Sûl)

### 4.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Lord of the Rings: The Fellowship of the Ring* (the Hobbits' dark arrival in Bree, meeting Strider at The Prancing Pony, the Nazgûl bed-slashing raid, and the Ringwraith ambush atop Weathertop).
- **Design Leads:** Alan Lee (watercolor architectural blueprints of damp medieval Bree and the jagged, lonely stone crown of Amon Sûl), John Howe (Nazgûl & Arnorian ruin moods), Grant Major (Production Designer), Wētā Workshop (props, signage, Bree hillside bigature, Arnorian stonework modules).
- **Filming Sets:** Bree's full-scale exterior facades & mud lanes were constructed at **Fort Dorset** (old military barracks in Seatoun/Miramar, Wellington); Prancing Pony interior was a fully enclosed Wellington soundstage for smoke/firelight control. Weathertop's daytime approach was shot on rugged limestone-karst farmland near **Port Waikato** (North Island NZ), while the nighttime summit ruins and Ringwraith fight were built as a full-scale sculpted stone set inside a Wellington soundstage.

### 4.2 Architectural Silhouette & Massing
- **Bree (Town):** Insular, heavily fortified borderland settlement huddled against Bree-hill behind a tall earthen dyke, thorny hedge, and massive timber-barred West Gate with a small grated peephole shutter. Streets are tight, steep, and claustrophobic: crooked 2-to-3-story half-timbered houses with jettied (overhanging) upper stories, sagging damp thatched or mossy-shingle roofs, protruding stone chimneys, and tiny leaded-glass casements peering down onto slick cobbled mud lanes.
- **The Prancing Pony Inn:** Sprawling, asymmetrical multi-gabled coaching inn built directly into the hillside slope (so rear upper windows sit near hillside ground level). Features a broad stone-and-timber arched carriageway opening into a cobbled courtyard between two projecting wings, broad stone entrance steps leading to an open timber doorway, and an iron-bracketed swinging wooden signboard depicting a rearing white pony. Interior: low-ceilinged dark-beamed common room crowded with heavy oak tables, corner booths, and a roaring stone hearth.
- **Weathertop (Amon Sûl):** Isolated, steeply sloped conical grassy hill rising dramatically above undulating moorland and limestone ridges, crowned by a flat circular summit plateau (~40 m diameter). Around the perimeter stand the shattered, jagged remains of a massive circular Númenórean (Arnorian) watchtower: broken fluted/octagonal stone pillars, fractured cyclopean arch piers, collapsed entablature blocks, and a weathered stone stair ascending through a rocky dell/hollow tucked just below the rim.

### 4.3 Materials & PBR Surface Spec (WebGPU)
- **Bree Rain-Slicked Timber & Plaster:** Water-darkened rough-hewn oak beams (`#3A2D23`, roughness `0.28–0.45` when rain-wet), stained wattle-and-daub plaster (`#8F8372`), sodden moss-streaked straw thatch (`#544B3C`, roughness `0.90`).
- **Muddy Cobbles & Puddles:** Deep specular contrast — wet rutted mud (`#2E261F`, roughness `0.15`) interspersed with worn river cobblestones (`#545658`, roughness `0.22`) reflecting warm amber window light and raindrop ripples.
- **Weathertop Arnorian Stone:** Cold, ancient pale-grey to dark-slate dressed Númenórean limestone/granite (`#6F7478` to `#4B5054`), heavily lichen-spotted (`#69725B`), chiseled precision joints split by millennia of frost-heave, matte weathered roughness `0.78–0.90`.
- **Highland Karst Grass & Scree:** Windswept muted olive-brown tussock grass (`#4A533D`), pale grey exposed karst limestone outcrops (`#8A8E8C`).

### 4.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Rain-Wet Timber (Bree) | `#3A342E` | Jettied oak framing, West Gate planks, shutters |
| Muddy Lane & Peat | `#4A3A2D` | Wet cobbled streets, Prancing Pony floors |
| Prancing Pony Hearth Glow | `#D47A2A` | Leaded windows, lanterns, indoor fireplace & pipe smoke |
| Arnorian Ruin Stone | `#6F7478` | Weathertop columns, fractured walls, rubble |
| Karst Moorland Grass | `#3E4F3D` | Conical hill flanks, Port Waikato highland slopes |
| Storm-Night Fog Blue | `#1F2B38` | Bree downpour sky, Weathertop Nazgûl moonlight |
| Campfire Ember Accent | `#E86B25` | Hobbits' small sheltered fire in Weathertop hollow |

### 4.5 Scale, Elevation & Spatial Footprint
- **Bree Precinct:** ~280 m × 220 m walled village climbing Bree-hill; outer gatehouse walls ~5.5 m high; Prancing Pony footprint ~36 m × 24 m with 3 stories (~11 m ridge height); narrow streets 3.5–5 m wide to exaggerate claustrophobia.
- **Weathertop (Amon Sûl):** Conical hill rises ~140–180 m above the surrounding Great East Road plain (~300 m base diameter). Summit watchtower ring diameter ~32–38 m; surviving shattered stone columns stand 4.5–9 m tall; hollow camp dell sits ~12 m below the summit rim on the western flank.

### 4.6 Lighting, Atmosphere & Moods
- **Bree Rain-Slicked Night:** Heavy diagonal torrential rain, cool slate-blue overcast night ambient (`#1F2B38`), intense local pools of warm tungsten-orange (`2300 K`) spilling from rain-beaded leaded windows and swinging wrought-iron street lanterns onto specular mud puddles; dense peat chimney smoke hanging low over roofs.
- **Prancing Pony Interior:** Thick volumetric tobacco smoke catching shafts of warm hearthlight (`2200 K`), deep impenetrable shadows in corner alcoves (Strider's pipe ember glow).
- **Weathertop Dusk & Midnight Ambush:** Vast exposed windswept twilight sky turning cold silver-indigo (`7800 K` moonlight rim-lighting the jagged column ring); single flickering orange campfire (`2000 K`) trapped inside the rocky hollow below; thin racing ground mist whipping across the stone circle.

### 4.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Bree West Gate Arrival:* Low-angle Hobbit POV looking up at the towering dripping timber gatehouse and glowing peephole lantern in pouring rain.
  2. *Prancing Pony Street Reveal:* Wet cobbled lane plunging down between overhanging dark gables toward the illuminated archway and creaking rearing-pony signboard.
  3. *Weathertop Crown Silhouette:* Wide heroic low-angle from the grassy moorland showing the conical hill topped by the broken tooth-like ring of Arnorian columns against brooding storm clouds; secondary top-down circular framing inside the shattered column ring as five Nazgûl close in.
- **Hero Props:** Bree West Gate iron peephole grate & lantern pole, Prancing Pony painted swinging signboard, wrought-iron street brackets, wooden rain barrels & horse troughs, pewter tankards / clay pipes / trestle tables (Prancing Pony), Arnorian carved broken column capitals & fallen lintels, stone fire-ring & cast-iron frying pan (Weathertop hollow), ancient weathered stone stairs.

### 4.8 Verified Reference URLs
- [Tolkien Gateway — Bree](https://tolkiengateway.net/wiki/Bree)
- [Tolkien Gateway — Weathertop](https://tolkiengateway.net/wiki/Weathertop)
- [LOTR Fandom Wiki — Bree](https://lotr.fandom.com/wiki/Bree)
- [LOTR Fandom Wiki — Weathertop](https://lotr.fandom.com/wiki/Weathertop)
- [Wētā Workshop — The Prancing Pony Inn Environment](https://www.wetanz.com/us/the-prancing-pony-inn)
- [Wētā Workshop — Weathertop Environment](https://www.wetanz.com/us/weathertop-environment)
- [The Wētā Museum — Prancing Pony Environment](https://www.thewetamuseum.com/lotr_ssw/environments/sswenviro_prancingpony.html)
- [New Zealand Film Map — Port Waikato (Weathertop)](https://newzealandfilmmap.com/locations/port-waikato-weathertop/)

---

## 5. Erebor (The Lonely Mountain) & Dale

### 5.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Hobbit: An Unexpected Journey* (Prologue — Erebor & Dale at peak prosperity and Smaug's fiery sack), *The Desolation of Smaug* (Secret Door, Hall of Kings, Treasure Hoard, Great Forges), and *The Battle of the Five Armies* (Front Gate rampart defense, ruined Dale urban combat, Ravenhill).
- **Design Leads:** Dan Hennah (Production Designer), Alan Lee (historical weight & weathered Dale ruins), John Howe (Norse-Germanic & geometric Dwarven monumentalism), Wētā Workshop concept artists (including Nick Keller; environment sculptors David Tremont & Leonard Ellis — documented in *The Hobbit: Chronicles: Art & Design* by Daniel Falconer), Wētā FX (colossal digital mountain, infinite golden treasury, Battle of the Five Armies valley).

### 5.2 Architectural Silhouette & Massing
- **The Lonely Mountain (Erebor):** Solitary, jagged, volcanic-profile alpine massif rising abruptly out of flat northern plains with radiating buttress spurs (south-western and south-eastern arms cradling the valley of Dale, plus the northern spur of **Ravenhill** crowned with a ruined stone guardhouse).
- **Erebor Front Gate:** Carved directly into the sheer green-veined cliff face at the mountain's southern base. Two colossal seated/standing **Dwarf-king stone monoliths** (hammer and crown motifs, severe geometric bearded reliefs) flank a deeply recessed, stepped trapezoidal portal framed by cantilevered stone bastions, runic friezes, and a sweeping defensive causeway bridging the outflow of the River Running.
- **Interior — Hall of Kings, Treasury & Forges:** Cataclysmic vertical scale. Forest of towering faceted octagonal/square stone pillars inlaid with gold geometric bands; un-railed zig-zag stone stairways spanning abyssal chasms; elevated **Throne of Thrór** carved into a monumental faceted stone dais inlaid with the glowing Arkenstone socket; vast cavernous **Treasury Hall** buried in rolling dunes of gold coins & goblets; colossal industrial **Gallery of the Kings / Great Forges** housing giant furnace crucibles and the massive golden Dwarf-king statue mold.
- **Dale (Southern Valley City):** Nestled along the banks of the River Running in the amphitheater between Erebor's southern spurs. Heavily inspired by **Romanesque & medieval European masonry** (reminiscent of Rothenburg ob der Tauber): thick semicircular stone arches, stepped terraced plazas, vaulted arcades, steeply pitched dark slate roofs, timber-framed market upper floors, arched stone river bridges, and a tall square stone **Bell Tower**. Post-Smaug state: charred roofless stone shells, shattered arches, ash-draped cobbles, and drifting winter snow.

### 5.3 Materials & PBR Surface Spec (WebGPU)
- **Erebor Green-Veined Granite / Jade-Slate:** Signature cool dark blue-green/charcoal hewn stone (`#2F3D3B` to `#495252`) with razor-sharp chamfered bevels, inlaid runic grooves, and polished specular highlights on carved faces (`roughness 0.38–0.65`).
- **Dwarven Gold & Burnished Bronze:** Hyper-reflective hoard gold (`#D9A438`, metallic `0.98`, roughness `0.16–0.28`), geometric gilded pillar capitals, hammered brass forge conduits, and molten liquid gold (`#FFAE19`, high emissive glow).
- **Dale Romanesque Masonry & Slate:** Warm honey-buff and weathered grey limestone ashlar (`#9C8B78` pre-Smaug; soot-blackened `#4A4643` post-Smaug, roughness `0.75–0.88`), weathered blue-grey slate roof shingles (`#4B535C`), charred structural roof beams (`#1F1C1A`).
- **Alpine Snow & Glacial River:** Crisp high-albedo wind-packed snow (`#DCE4EA`, roughness `0.60`, subtle blue subsurface tint in shadow) clinging to mountain ledges and ruined Dale walls.

### 5.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Erebor Carved Green-Slate | `#2A3634` | Front Gate monoliths, Hall of Kings pillars |
| Mountain Granite Cliff | `#495252` | Solitary peak rock faces, causeway bastions |
| Dwarven Hoard Gold | `#D9A438` | Pillar gilding, treasure dunes, molten gold |
| Dale Warm Limestone | `#8C7A6B` | Romanesque arches, terraced market facades |
| Soot & Ruin Ash | `#332F2D` | Scorched Dale shells, dragon-charred stone |
| Alpine Snow / Mist | `#B7C4CC` | Peak snowfields, freezing Battle of Five Armies sky |
| Forge & Dragon Ember | `#E85D1A` | Great Forges furnaces, Smaug's fire glow |

### 5.5 Scale, Elevation & Spatial Footprint
- **The Lonely Mountain:** Rising ~1,600–2,000 m above the surrounding plain (footprint ~14 km diameter at macro world scale; hero Front Gate + Dale gameplay basin ~1.5 km × 1.2 km).
- **Erebor Front Gate:** Twin flanking Dwarf-king monoliths rise **~75–90 m tall**; recessed main gate portal ~28 m high × 18 m wide; approach stone causeway ~120 m long.
- **Hall of Kings / Treasury:** Interior cavern spans ~140 m wide × 280 m long × 95 m ceiling height; structural gold-ribbed pillars ~8 m square × 80 m tall.
- **Dale:** ~650 m × 500 m tiered valley city stepping down ~45 m along the River Running; central Bell Tower rises ~34 m.

### 5.6 Lighting, Atmosphere & Moods
- **Golden Age Prologue:** Bright crisp alpine sunlight (`5500 K`), golden dust motes in sunlit stone markets of Dale, warm torch/brazier brilliance inside Erebor's gilded halls (`2500 K`).
- **Desolation & Dragon Lair (*DOS*):** Pitch-dark cavernous interior pierced by harsh cold blue skylight shafts (`7200 K`) from high mountain fissures colliding with intense warm golden bounce light off acres of treasure and Smaug's fiery underbelly (`2200 K`).
- **Battle of the Five Armies (Winter Siege):** Bleak, overcast leaden-grey winter sky (`6500 K`), heavy freezing valley fog, falling snow/ash particles, stark silhouette contrast between dark slate Erebor and white snowfields.

### 5.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Front Gate Monumental Reveal:* Low-angle centered along the stone causeway looking straight through the twin 80 m Dwarf-king colossi into the deeply recessed geometric gate portal, snow-covered peak towering into cloud above.
  2. *Hall of Kings Vertical Plunge:* High aerial crane shot diving past colossal gold-banded square pillars down onto rolling gold-coin dunes and the raised Throne of Thrór.
  3. *Ruined Dale Looking North:* Framed through a shattered Romanesque stone archway in snow-dusted Dale, looking straight up the valley toward the dark geometric fortress carved into Erebor's flank.
- **Hero Props:** Twin colossal Dwarf-king gate statues, recessed geometric runic gate doors & Thorin's defensive barricade wall, Throne of Thrór with Arkenstone dais, gold-inlaid faceted pillars, treasure coin-pile mounds & jeweled chalices, molten-gold forge channels & giant bellows, Dale's Windlance iron ballista (mounted on the ruined Bell Tower), Romanesque arched aqueducts & stone market fountains.

### 5.8 Verified Reference URLs
- [Tolkien Gateway — Erebor](https://tolkiengateway.net/wiki/Erebor)
- [Tolkien Gateway — Dale](https://tolkiengateway.net/wiki/Dale)
- [LOTR Fandom Wiki — Erebor](https://lotr.fandom.com/wiki/Erebor)
- [LOTR Fandom Wiki — Dale](https://lotr.fandom.com/wiki/Dale)
- [Wētā Workshop — Front Gate to Erebor Environment](https://www.wetanz.com/us/front-gate-to-erebor)
- [Wētā Workshop — The Hobbit: Chronicles Art & Design](https://www.wetanz.com/nz/chronicles-1-art-and-design)
- [TheOneRing.net — Dale and Lake-town: The Tale of Two Cities](https://www.theonering.net/torwp/2012/07/26/59897-dale-and-laketown-the-tale-of-two-cities/)

---

## 6. Lake-town (Esgaroth)

### 6.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Hobbit: The Desolation of Smaug* (arrival by Bard's barge, smuggled entry, Master's hall, Orc roof chase) and *The Hobbit: The Battle of the Five Armies* (Smaug's nocturnal firebombing and collapse of Esgaroth).
- **Design Leads:** Dan Hennah (Production Designer — "Venice of Middle-earth" canal network & pile-dwelling urbanism), Alan Lee (melancholic, leaning timber concept art inspired by Neolithic European lake pile-dwellings and medieval Slavic/maritime towns), Wētā Workshop (massive practical "bigature" of the whole stilt-city + fishing/trade prop dressing), Wētā FX (icy Long Lake water simulation, winter mist, fire destruction).
- **Filming Sets:** Enormous partial full-scale practical set constructed over an outdoor shallow water tank on the **Stone Street Studios backlot** in Wellington, featuring functional wooden docks, navigable canals, tilting 2–3 story timber shacks, and real icy water channels.

### 6.2 Architectural Silhouette & Massing
- **Urban Plan:** Densely packed, organically accreted wooden island-city resting entirely upon thousands of driven timber pilings sunk into the bed of Long Lake, linked to the western shore by a long timber trestle bridge. Narrow plank-lined waterways act as streets, crossed by creaking humped footbridges and suspended rope pulleys.
- **Building Typology:** Precariously leaning 2-to-4-story weathered timber houses with steep overhanging gables, patched plank cladding, rusted corrugated metal/shingle/thatch roofs, rickety exterior stairs, and smoking crooked stovepipes. Heavy industrial timber cranes, wooden wind-driven bilge pumps/windmills, and a massive rusted iron-and-timber **Water Sluice Gate** guard the town's main canal entrance.
- **Master's Town Hall & Market Square:** Central civic anchor rising above the cramped tenements — a grander, pseudo-opulent weathered timber-and-stone hall with gilded peeling trim, carved dragon/fish finials, elevated portico, and a central plank marketplace plaza overlooking the ice-rimmed basin.
- **Backdrop Sightline:** Directly north across the frozen mist of Long Lake looms the monumental snowy silhouette of **Erebor (The Lonely Mountain)** — a constant psychological weight over every skyline frame.

### 6.3 Materials & PBR Surface Spec (WebGPU)
- **Waterlogged Weathered Timber & Pilings:** Bleached silver-grey dry planks above (`#7B7066`, roughness `0.84`) grading vertically down into dark rotting water-soaked timber (`#342B24`, roughness `0.25`) encrusted with dark green lake algae (`#2E3B2B`) and icicles at the waterline.
- **Rusted Iron & Salvaged Copper:** Heavy corroded iron chains, pulley gears, sluice portcullis, and roof patches (`#6E3D26` to `#4A332B`, metallic `0.70`, roughness `0.68–0.85`).
- **Tattered Canvas, Nets & Frost:** Salt-stiffened fishing nets, patched sailcloth awnings (`#A89F8F`), frost rime crusting horizontal rail tops and roof eaves (`#D6E2E8`, roughness `0.50`).
- **Icy Long Lake Water:** Cold metallic slate-blue water (`#2C3E4A`) carrying drifting slush ice floes (`#CFDCE3`, SSS tint), low mirror ripples reflecting warm oil-lamp pools.

### 6.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Weathered Driftwood Timber | `#5B4C41` | Cladding, pilings, boardwalks, skiffs |
| Bleached Plank Grey | `#7B7066` | Frosted gables, weathered shingle roofs |
| Rusted Iron & Sluice | `#8B4D2E` | Chains, pulleys, roof patches, hearth coal |
| Icy Long Lake Slate | `#4E626E` | Canal water, freezing fog shadows |
| Freezing Mist & Snow | `#DCE5EA` | Dense lake fog, roof frost, distant Erebor snow |
| Oil Lamp Amber | `#E2923B` | Sconces, tavern windows, barge lanterns |
| Smaug Firestorm (Alt) | `#FF5A14` | Nocturnal dragon-fire inferno state |

### 6.5 Scale, Elevation & Spatial Footprint
- **Town Footprint:** ~420 m × 360 m irregular wooden cluster floating ~180 m offshore in Long Lake; main canal widths 6–12 m, side alleys/canals 2.5–4 m.
- **Verticality:** Pilings rise 2–3.5 m above winter waterline; residential timber gables reach 9–14 m; the Master's Town Hall and Bard's Windlance clock/bell tower spire rise ~24–28 m.

### 6.6 Lighting, Atmosphere & Moods
- **Freezing Overcast Winter (*DOS*):** Low, flat, desaturated blue-grey diffuse daylight (`6800 K`), heavy volumetric lake fog obscuring the horizon beyond 150 m (except Erebor's looming peak piercing upper clouds), wisps of grey coal-chimney smoke, punctuated by warm glowing amber oil lamps (`2400 K`) reflecting in dark canal water.
- **Smaug's Firestorm (*BOTFA* Night):** Pitch-black winter sky lit violently from above by sweeping cones of incandescent orange-gold dragon fire (`2000 K`), billowing illuminated smoke plumes, glowing embers raining into sizzling lake water.

### 6.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Water-Level Canal Barge Approach:* Low skiff POV gliding past mossy timber pilings and hanging fishing nets through the towering rusted Water Sluice Gate into fog-draped leaning gables.
  2. *Rooftop Overview Toward Erebor:* Elevated angle across frost-rimmed wooden gables, smoking chimneys, and windmills with the colossal snowy triangle of the Lonely Mountain looming directly behind the town.
  3. *Master's Market Square:* Wide civic view across plank quays, stacked fish barrels, and hung oil lanterns facing the ornate timber facade of the Master's Hall.
- **Hero Props:** Rusted Water Sluice Gate with iron chain winch, wooden flat-bottomed trading barges & skiffs, stacked herring barrels & hanging dried-fish racks, timber hoist cranes & rope pulleys, sagging plank footbridges, Master's ornate gilded sedan chair & civic banners, Bard's roof-mounted Windlance & Black Arrow, flickering iron pier braziers.

### 6.8 Verified Reference URLs
- [Tolkien Gateway — Lake-town](https://tolkiengateway.net/wiki/Lake-town)
- [LOTR Fandom Wiki — Lake-town](https://lotr.fandom.com/wiki/Lake-town)
- [Wikipedia — Esgaroth](https://en.wikipedia.org/wiki/Esgaroth)
- [TheOneRing.net — How Wētā Brought Lake-town to Life](https://www.theonering.net/torwp/2014/04/03/88295-see-how-weta-brought-lake-town-to-life-for-the-hobbit-the-desolation-of-smaug/)
- [TheOneRing.net — Dale and Lake-town: The Tale of Two Cities](https://www.theonering.net/torwp/2012/07/26/59897-dale-and-laketown-the-tale-of-two-cities/)

---

## 7. Mirkwood & Thranduil's Halls (The Woodland Realm / Felegoth)

### 7.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Hobbit: The Desolation of Smaug* (corrupted Mirkwood spider-webbed paths, Enchanted Stream, subterranean Woodland Realm palace, Thranduil's throne room, cellars & barrel river escape).
- **Design Leads:** Alan Lee (conceptual shift from sunlit Rivendell to raw, ancient, subterranean Sindarin/Silvan organic architecture inspired by Thingol's First Age Menegroth in Doriath), Dan Hennah (Production Designer — balancing primitive woodland craft with Thranduil's austere royal opulence), Wētā Workshop (leaf-motif autumnal armor, crystal/antler throne, wine-cellar props), Wētā FX (infinite honeycombed rock caverns, volumetric river mist, shimmering water caustics).
- **Filming Sets:** Mirkwood was built largely as a dense indoor soundstage forest in Wellington (total lighting/fog control for hallucinogenic disorientation). Thranduil's Halls combined partial practical sets (throne dais, dungeon cell grates, cellar barrel chute, river bank) shot against neutral green screen for Wētā FX subterranean cavern extensions.

### 7.2 Architectural Silhouette & Massing
- **Mirkwood Forest (Exterior):** Claustrophobic, vertically oppressive primeval canopy of gnarled, black-barked colossal oaks/beeches whose writhing limbs interlock overhead to extinguish daylight. Swollen exposed buttress roots choke the narrow, mossy Elf-path; dense sheets of taut silk spiderwebs bridge upper boughs; sickly glowing fungi and ruined overgrown stone waymarkers dot the forest floor.
- **Woodland Realm Exterior Gate:** Massive twin sculpted stone-and-timber arched doors set deep inside a cliff-side grotto behind a roaring natural **waterfall and narrow arched stone bridge** spanning the Forest River chasm — seamlessly camouflaged into root-draped rocky crags.
- **Thranduil's Halls (Subterranean Palace):** Vast, multi-tiered honeycombed subterranean chasm echoing an underground cathedral of living nature. Towering cave rock pillars are sculpted and fused with colossal petrified descending tree roots; sweeping, **organic Art Nouveau root-carved aerial bridges** and cantilevered spiral stairways crisscross abyssal gorges without rigid rectilinear geometry.
  - **Throne Chamber:** Elevated rocky outcrop crowned by Thranduil's dramatic twisting stag-antler and carved-wood throne beneath cascading autumnal-leaf bronze filigree canopies and suspended crystal/amber lanterns.
  - **Dungeons & Wine Cellars:** Stacked cave-hewn prison alcoves lined with intricate curved bronze-and-iron branch-motif gates; deep below, vaulted stone wine cellars with a timber trapdoor emptying directly into a churning subterranean river rapids tunnel sealed by a colossal vertical drop-portcullis **Water-Gate**.

### 7.3 Materials & PBR Surface Spec (WebGPU)
- **Mirkwood Corrupted Bark & Webs:** Deep charcoal-umber gnarled bark (`#231E1A`, roughness `0.90`, deep furrowed normal map), sickly olive-grey moss (`#343E29`), semi-translucent backlit silk cobwebs (`#B7BEB9`, alpha-blended anisotropic sheen).
- **Cavern Living Rock (Thranduil's Halls):** Cool, damp slate-grey & silver-veined karst limestone (`#5C646B` to `#3C4349`, roughness `0.35–0.65` with wet mineral streaks near waterfalls).
- **Carved Petrified Wood & Root Bridges:** Sculpted warm bronze-brown heartwood (`#5A402E`, roughness `0.55–0.70`) polished smooth along handrails and woven seamlessly into living rock faces.
- **Elven Autumnal Metals & Amber Glass:** Brushed burnished copper-gold (`#B87D3B`, metallic `0.88`, roughness `0.30`), hand-blown translucent amber lantern glass (`#E89A34`, emissive `2.0+`), pale silver-white crystal accents on Thranduil's dais.

### 7.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Mirkwood Sickly Shadow | `#1A241B` | Deep forest canopy, suffocating undergrowth |
| Gnarled Bark & Mud | `#3A2F2A` | Twisted trunks, exposed roots, forest floor |
| Subterranean Slate Rock | `#5C646B` | Honeycombed cavern walls, carved stone bridges |
| Glowing Amber Lanterns | `#D98A2B` | Hanging palace lanterns, warm bounce on rock |
| Subterranean River Cyan | `#8AB4BD` | Cavern waterfalls, reflected water caustics |
| Autumnal Bronze Filigree | `#A66D36` | Dungeon gates, Thranduil's throne & regalia |
| Bruised Twilight Mist | `#3A3846` | Mirkwood hallucinogenic fog & spider canopy |

### 7.5 Scale, Elevation & Spatial Footprint
- **Mirkwood Canopy:** Giant gnarled trees rise 40–65 m tall with 3–5 m trunk diameters; Elf-path width ~2.5 m winding through dense understory.
- **Thranduil's Halls Central Cavern:** Enormous vertical chasm ~160 m wide × 220 m deep × 110 m ceiling height; tiered root-carved bridges span 25–45 m between central rock spires; Throne dais rises ~18 m above the main ceremonial hall bridge; subterranean Forest River tunnel ~14 m wide below the wine cellars.

### 7.6 Lighting, Atmosphere & Moods
- **Mirkwood Forest:** Oppressive low-key desaturated green-purple murk (`6500 K` dim canopy filter), thick volumetric ground fog (`#262D27`), floating glowing spore motes, eerie isolated pools of greenish phantom lantern-light, almost zero direct sky visibility.
- **Thranduil's Halls:** Dramatic warm-vs-cool subterranean chiaroscuro — cold silver-cyan shafts of daylight/moonlight (`7400 K`) plunging through high cavern fissures and glistening off wet slate waterfalls, balanced against hundreds of warm golden-amber hanging lanterns (`2500 K`) casting upward rippling water caustics across vaulted stone ceilings.

### 7.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Mirkwood Canopy Break (Bilbo's Tree-Top Moment):* Ascending out of suffocating black-green webbed gloom into dazzling golden sunlight above a sea of dark emerald treetops, with blue butterflies fluttering and Erebor visible on the far horizon.
  2. *Woodland Realm Bridge & Waterfall Gate:* Symmetrical exterior wide shot across the curved stone river bridge toward the colossal arched doors framed by cascading waterfalls and hanging moss.
  3. *Central Cavern Chasm:* Sweeping vertical dolly inside Thranduil's Halls revealing layered root-carved bridges suspended over misty amber-lit chasms leading up to the glowing stag-antler throne.
- **Hero Props:** Sculpted stag-antler & twisted-branch Throne of Thranduil, organic Art Nouveau hanging amber glass lanterns, curved iron-and-bronze branchwork dungeon cell gates, colossal twin magic-sealed entrance doors, massive iron river Water-Gate portcullis, oak wine barrels & trapdoor chute, giant glowing Mirkwood spider webs & cocoons, overgrown Elven trail waymarkers.

### 7.8 Verified Reference URLs
- [Tolkien Gateway — Thranduil's Halls](https://tolkiengateway.net/wiki/Thranduil%27s_Halls)
- [LOTR Fandom Wiki — Thranduil's Halls](https://lotr.fandom.com/wiki/Thranduil%27s_Halls)
- [Middle-earth Cinematic Universe Wiki — Elvenking's Halls](https://the-middle-earth-cinematic-universe.fandom.com/wiki/Elvenking%27s_Halls)
- [Wētā Workshop — Masters Collection: Thranduil, the Woodland King](https://www.wetanz.com/eu/masters-collection-thranduil-the-woodland-king)
- [ArtStation — Thranduil Environment / Sculpture Reference](https://stevensaunders.artstation.com/projects/Gamed1)

---

## 8. Rhûn (Eastern Lands, Stoor Canyon & Caras Gaer)

### 8.1 Canonical & Adaptation Lineage
- **Screen Sources:** *The Rings of Power* Season 2 (the Stranger, Nori, and Poppy's journey across the scorching desert of Rhûn; Tom Bombadil's desert outpost; the hidden **Stoor Canyon oasis cliff village**; and **Caras Gaer**, stronghold of Ciarán Hinds' Dark Wizard and the Gaudrim / pale-robed Mystics).
- **Design Leads:** Kristian Milsted (*RoP* S2 Production Designer) and Tina Jones (Set Decorator), tasked with visualizing a completely unseen region of Middle-earth with Eastern/Middle Eastern vernacular and stark brutalist monumentalism.
- **Filming Locations & Sets:** Location exteriors shot across the volcanic arid landscapes of **Tenerife (Canary Islands)** — specifically **Teide National Park** (Las Cañadas crimson/ochre volcanic badlands and eroded rock spires) and **San Juan de la Rambla** — seamlessly blended with massive practical UK soundstage canyon cliff dwellings and megalithic citadel interiors.

### 8.2 Architectural Silhouette & Massing
- **Rhûn Desert Macro Landscape:** Endless sun-blasted expanse of flat-topped crimson and ochre mesas, volcanic basalt ridges, wind-carved hoodoos, and labyrinthine narrow sandstone slot canyons offering the only shade against blistering winds.
- **Sub-Zone A — Stoor Canyon Oasis Cliff Village ("Sûzat" Ancestral Refuge):** Hidden inside a deep, sinuous desert ravine around a precious natural spring/oasis. Vernacular earth-bound inversion of Shire smials: rounded mudbrick and hand-carved sandstone cave-dwellings recessed directly into sheer terraced canyon walls. Linked vertically and across the chasm by weathered **wooden scaffolding, rope suspension bridges, pulley hoists, woven reed shade-canopies**, and terraced pocket gardens of lush oasis greens and hanging vines surrounding a central stone well/basin.
- **Sub-Zone B — Caras Gaer (The Dark Wizard's Citadel):** Located in arid mountainous western Rhûn. Severe, **brutalist megalithic & skeletal sandstone/basalt fortress** rising directly out of jagged mountain cliffs. Silhouette defined by towering, sharp, blade-like monolithic stone pylons, unadorned cyclopean battered walls, tall narrow vertical slit openings, monumental stylized statues, and forbidding open-air ritual courtyards. Interiors feature cavernous pitch-dark pillared halls, elevated stone dais-thrones, ritual braziers, and narrow skylight shafts slicing dramatically through incense smoke.

### 8.3 Materials & PBR Surface Spec (WebGPU)
- **Wind-Sculpted Crimson/Ochre Sandstone (Mesas & Canyon):** Layered horizontal sedimentary strata (`#B55835` crimson iron-oxide to `#D4955A` bleached ochre), high-frequency wind-fluted normal maps, bone-dry matte roughness `0.85–0.94`, dusty sand-drift accumulation in crevices.
- **Stoor Sun-Baked Adobe & Woven Reeds:** Hand-plastered earthen mudbrick matching canyon clay (`#C2885C`, roughness `0.92`), sun-bleached driftwood scaffolding (`#9A8670`), tightly woven palm/reed sunscreens and patched desert-linen awnings (`#C9BFA8`, double-sided translucent alpha).
- **Caras Gaer Megalithic Stone:** Stark, forbidding weathered dark slate-basalt and bleached bone-sandstone cyclopean slabs (`#3B3A3D` and `#9E9587`, roughness `0.78–0.88`), corroded ritual ironwork (`#2A2829`, metallic `0.75`), soot-stained fire-pit basins.
- **Oasis Water & Desert Flora:** Crisp emerald-jade spring water (`#3D6B5E`) framed by lush date-palm fronds, desert reeds, and hanging canyon moss (`#5B7344`).

### 8.4 Color Palette (Hex)
| Role | Hex | Usage |
|---|---|---|
| Crimson Desert Mesa | `#B55835` | Canyon cliffs, volcanic rock strata (Teide) |
| Sun-Baked Ochre Sand | `#D4955A` | Desert floor, dunes, Stoor adobe mudbrick |
| Bleached Bone / Linen | `#C9BFA8` | Stoor woven sunshades, Mystic vestments, dust haze |
| Oasis Palm & Moss | `#5B7344` | Hidden Stoor canyon terraces, spring reeds |
| Caras Gaer Basalt Slate | `#3B3A3D` | Brutalist citadel pylons, cyclopean walls, iron |
| Harsh Desert Zenith Sky | `#C8D6DE` | Heat-bleached high-glare sky, blowing sand haze |
| Ritual Brazier Fire | `#D96420` | Caras Gaer dark-hall fire pits & torch shafts |

### 8.5 Scale, Elevation & Spatial Footprint
- **Stoor Slot Canyon Village:** ~180 m long winding ravine, 25–40 m wide between sheer 45–65 m tall sandstone walls; cliff dwellings stacked across 4–5 vertical rock ledges (0–28 m above canyon floor).
- **Caras Gaer Citadel:** ~320 m × 260 m fortified rocky acropolis perched 120 m above surrounding badlands; monolithic skeletal pylons/spires rise 50–70 m above the courtyard floor; central throne/ritual hall ~24 m wide × 48 m long × 26 m high.

### 8.6 Lighting, Atmosphere & Moods
- **Blistering Desert Midday (Outer Rhûn):** Blinding high-contrast zenith sunlight (`5800 K`, intensity 1.6×), shimmering heat-haze distortion near ground level, pale ochre airborne dust scattering (`#DFB98A`), razor-sharp dark shadows inside slot canyons.
- **Stoor Canyon Oasis Shade:** Cool bounced terracotta indirect light inside the deep ravine, dramatic diagonal shafts of warm sun slicing down through woven reed canopies onto emerald oasis foliage and sparkling spring water.
- **Caras Gaer Chiaroscuro:** Oppressive, stark architectural shadows inside pitch-dark stone halls cut by razor-thin blinding sunbeams (`5400 K`) through vertical stone slits, paired with smoldering orange-red ritual fire pits (`2100 K`) and drifting ceremonial smoke.

### 8.7 Iconic Camera Sightlines & Hero Props
- **Sightlines:**
  1. *Desert Horizon & Mesas:* Ultra-wide low-horizon shot across cracked ochre clay and wind-blown sand ripples toward jagged crimson volcanic spires under a bleached sky.
  2. *Stoor Canyon Vertical Reveal:* Looking straight up from the green oasis well through tiers of round mudbrick cliff-doors, hanging laundry/woven awnings, and crisscrossed rope bridges to a thin ribbon of sky.
  3. *Caras Gaer Monolith Approach:* Dramatic low-angle pushing up a barren stone causeway framed by towering jagged skeletal sandstone/basalt monoliths silhouetted against dusty amber twilight.
- **Hero Props:** Stoor round mudbrick cliff doorways & wooden shutter screens, rope suspension bridges & timber bucket pulleys, oasis stone wellhead & clay amphorae, woven sun-canopy sails, carved Stoor ancestral staffs/maps, Caras Gaer towering ritual monoliths, hanging iron fire braziers, Dark Wizard's gnarled staff, crumbling scrolls & esoteric astronomical/magical brass instruments, Gaudrim bone-mask standards.

### 8.8 Verified Reference URLs
- [Tolkien Gateway — Rhûn](https://tolkiengateway.net/wiki/Rh%C3%BBn)
- [LOTR Fandom Wiki — Caras Gaer](https://lotr.fandom.com/wiki/Caras_Gaer)
- [BFDG — Rings of Power Season 2 Production Design Dossier (Kristian Milsted PDF)](https://awards.britishfilmdesigners.com/wp-content/uploads/2024/11/Rings-of-Power-S2_BFDG-d4d0c9877cd153beeb570580fe029770.pdf)
- [Wētā Workshop Design Studio ArtStation — Rings of Power Album](https://wetaworkshopdesignstudio.artstation.com/albums/13594167)

---
