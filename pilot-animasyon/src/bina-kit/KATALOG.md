# SCENE CATALOG — "drawing set" kit (bina-kit)

You turn a finished narration into a **scene draft**: one JSON object that says which coded 3D diagram scene plays under which sentences. The scenes are rendered by code, so only what is listed here exists. Nothing is drawn freehand, there are no photos and no AI images.

## 1. What you return

```json
{
  "baslik": "Why Are New American Houses Built So Close Together?",
  "kalip": "ikiBina",
  "sahneler": [
    {"birim": 0, "tip": "sokak", "ortam": "aksam", "p": {"evler": ["kutu", "egimli", "kutu", "kutu", "egimli"], "aralik": 1.4}},
    {"birim": 2, "tip": "kapak", "p": {"baslik": "Why are new American houses built so close together?"}},
    {"birim": 3, "tip": "veriIzgara", "bolum": {"ust": "A-1", "ad": "Block", "olcek": "1:1000"}, "p": {"adimlar": [{"t": 0, "oran": 0.35}, {"t": "b5+0.4", "oran": 1.0}]}}
  ]
}
```

- The narration is given to you as numbered **units** (`b0`, `b1`, …), each with its text and length in seconds.
- `birim` = the unit where the scene **starts**. A scene runs until the next scene's `birim`. The first scene starts at `0`; numbers must increase. You never write durations.
- `tip` = a scene type from section 4. `p` = that type's parameters. Unknown fields are rejected.
- Return **only** the JSON object.

### Times inside a scene

Every field named `t`, `t0`, `tSol`… is a moment inside the scene. Write it as:

| form | meaning |
|---|---|
| `"b7"` | the moment unit 7 starts being spoken (must be a unit of this scene) |
| `"b7+1.5"` | 1.5 s after that |
| `3.2` | 3.2 s after the scene appears |
| `"son"`, `"son-1"` | the scene's end, one second before the end |

Tie every event to the sentence that names it: a label appears when its word is spoken, never before. Use `"bN+…"` rather than raw numbers whenever you can.

### Optional scene fields

- `ortam`: `"gun"` (default) | `"aksam"` | `"gece"` (windows glow). Use night or dusk for the cold open and for "at home, in the evening" moments, not everywhere.
- `kase`: up to 2 source stamps, `[{"t": "b10+1.2", "metin": "U.S. CENSUS", "alt": "NEW HOMES · MEDIAN"}]`. `metin` ≤ 22 characters, capitals. Stamp a scene **only** when the narration states a figure from that source. Default position is the top-right corner; override with `x`, `y` (pixels, 1920×1080) only if needed, and keep `y` ≤ 712.
- `kamera`: leave it out. Every type has a tuned default camera. Give `[{t, p:[x,y,z], h:[x,y,z], fov}]` keys only for a deliberate move (for example a close detail that pulls back), with at least two keys in time order.
- `gecis`: leave it out (the kit slides a new sheet in). `"kesme"` = hard cut, `"beyaz"` = dip to white.
- `rol`: `"kahraman"` for a topic-specific shot viewers should remember; otherwise omit it. The cold open is always a hero. Videos of 90 s or longer need at least two hero scenes using different visual mechanisms. Cards cannot be heroes.
- `sfx`: up to four restrained sync cues, for example `[{"t":"b14","tur":"tik","ses":0.16}]`. Use `kalem` when a drawing or layer appears and `tik` for one decisive measurement, mark or stamp. Do not score every movement; the compiler limits effect density.
- `bolum`: lightweight sheet change on a **3D scene**, `{"ust":"A-2","ad":"SECTION","olcek":"1:50"}`. It updates the small title-block strip and the final sheet index without stopping the picture. Prefer this over a full-screen `pafta` card.
- `varlik`: a stable asset name declared once in top-level `varliklar`. Use it when the same house/object returns in different scenes; the compiler injects that asset's defaults for the current scene type, and the scene may override only what changes.
- `not`: free text for yourself; ignored.

### Visual memory

For a recurring object, declare per-scene representations once instead of reinventing it in every scene:

```json
{
  "varliklar": {
    "ana_ev": {
      "tipler": {
        "sokak": {"evler":["kutu","egimli","kutu"]},
        "isaretliEv": {"ev":"egimli"}
      }
    }
  },
  "sahneler": [
    {"birim":0,"tip":"sokak","varlik":"ana_ev","p":{"aralik":1.8}},
    {"birim":4,"tip":"isaretliEv","varlik":"ana_ev","p":{"isaretler":[{"t":0.5,"n":"yan-pencere-ust","r":44}]}}
  ]
}
```

The channel profile owns semantic colours (`gorselDil.kavramRenkleri`): water stays `su`, faults stay `hata`, safe solutions stay `guvenli`. A new channel changes the palette in its profile without forking scene code.

## 2. The fixed skeleton (every video)

1. **Cold open** (first 2–5 scenes, ideally 20–60 s): prove one odd, concrete detail in uninterrupted 3D, then reveal the wider view. No card, chart, document or data dashboard first. Give the first 15 s at least two timed visual beats or camera moves: odd detail → visible consequence → wider cause. Videos of 3 minutes or longer cannot show the cover before 25 s. The reference channel earns its first title card only after the mystery is visually established.
2. **`kapak`** (cover sheet), once, after the cold open. It sits silently under a content sentence right after the cold open (the narration never announces the drawings or the sheets: Studio retention fell on "Let's open the drawings" in every video that had it).
3. **Sheets**: create sheet sections with `bolum` on the first 3D scene of each section: A-1, A-2…, a one-word `ad`, and an `olcek` that gets **smaller in ratio as the video goes deeper** (1:1000 → 1:500 → 1:100 → 1:50 → 1:20 → 1:5 → 1:1). The small title-block strip changes while the explanation keeps moving.
4. **Full-screen `pafta` is rare punctuation, not the default.** Use none in videos under 2.5 minutes; about one per 2.5 minutes thereafter, at a genuinely major turn. Keep at least two content scenes between full-screen cards. A card lasts about 4–6 s. The compiler rejects card-heavy plans.
5. **`asBuilt`** as the very last scene: the answer in one line.

`kalip` names the route the sheets take: `supheliler` (three common explanations tested and struck out, then the real one), `takip` (follow water, heat, sound or fire through the building), `zaman` (the same lot or room across decades), `sokum` (peel the building layer by layer), `ikiBina` (two buildings side by side, one difference per sheet), `olcek` (plain zoom from block to detail).

## 3. How to choose scenes

- **Foundations, basements, crawl spaces, slabs, frost depth, footings, soil, clay, cellars, groundwater → `temelKesit`.** It is the only scene that shows what is under the ground. `kesit` is a timber house above ground; `isaretliEv` circles only things you can see from outside (windows, doors, roof, eaves, the side yard) — never point it at a hidden footing, a cellar, clay or soil; `katmanYakin` is only for wall or roof build-ups (layers of a wall), not soil.
- **Bathrooms, plumbing, drains, traps, vents, stacks, soil pipes → `tesisatKesit` and `sifonDetay`.** `tesisatKesit` shows where the pipes run in a real house (one wall, stacked bathrooms, the stack through the roof, an old British pipe on the outside wall, water and air moving); `sifonDetay` is the close mechanism: the trap's water seal, the weir, the trap arm's slope and length, the vent, siphoning, and branch lengths to scale. Never use `akis` or `kesit` for plumbing. `tesisatKesit` may be up to 50 % of the 3D scenes; two `tesisatKesit` scenes in a row are cut together.
- **Bathroom electrics, light switches, pull cords, sockets, shocks, GFCI / RCD → `banyoElektrik`, `kacakDetay` and `dugmeDetay`.** If the narration describes a drawing (a plan, a red boundary, an arc, zones filling in, a triangle, the inside of the switch), use the matching option; never leave the narration describing something the picture does not show. `banyoElektrik` is one bathroom cut open from the front (two side by side to compare a US and a UK bathroom): where the switch is (US: on the wall by the door; UK: a pull cord hanging from a ceiling switch), the socket (US: a GFCI with TEST/RESET by the basin; UK: none, or a shaver-only socket), the bath zones around the tub, the cable hidden in the wall, and the light coming on when the cord is pulled or the switch flipped. `kacakDetay` is the mechanism on paper: live and neutral through a sensing ring, current out equals current back, a leak to the water pipe, the ring sees the difference and the contacts open. Never use `icMekan` for a bathroom.
- **The inside of a mechanism on paper → `detayPafta`.** Any small device the narration opens up (a switch, a breaker or RCD, a thermostat, a valve, a trap, a fuse) is drawn as a 2D detail sheet from primitives: hatched section, boxes, rings, terminal screws, live/neutral/earth wires, contacts that open or close, current dots along a wire, dimension lines and text. Prefer it over writing a new scene type; `kacakDetay` and `dugmeDetay` stay for their fixed drawings. Lay the parts out on the 0–100 grid (section 5), name the parts you label, and make every event the narration says (contacts close, current stops, a leak path appears) a timed field.
- **A room shown from inside with real fixtures → `odaKesit`.** It is the general room section: you give the room's size, door and window and place each object from the object library by name (bath, basin, mirror, toilet, ceiling light, pull cord, wall switch, sockets…, see section 5). Prefer it for any new room topic; `banyoElektrik` remains for the fixed US/UK bathroom layout. When the narration names an object, place that object in the room under that sentence. Objects never overlap: the compiler rejects an object standing inside another, sticking through a wall or standing in the door opening.
- **A comparison about depth is drawn in section, never with outside houses.** `abKiyas`, `vurguSira` and `isaretliEv` show houses from outside: two of them look the same whatever the narration says about their foundations. Deep against shallow, basement against slab, "walls already deep", "no room below", frost against no frost → `temelKesit` with two or three columns (for example `bodrum` against `serit`, or `bodrum` against `doseme`), each with a `baslik`. Use `abKiyas` only when the two houses differ above ground.
- **A room view (`icMekan`) shows only what is inside the room.** Never place its clouds on a bare wall for an idea (cost, a rule, a number, a depth). If the sentence is about the basement or the footing, use `temelKesit`; if it is a number, use a data scene.
- **A sentence that is struck out and rewritten** ("strike it through, write a new line") → `revizyonNotu`, not a row of houses.
- **Draw the depth the words claim.** A footing "below the frost line" needs `derinlik` at least 0.3 m deeper than the frost depth (the footing is 0.3 m thick). "Deep" against "shallow" must differ by at least 0.6 m.
- **Marks arrive with the words.** A label, cloud or region appears within about 1 s of the narration naming it, never 5 s early or late, and never in the last 1.5 s of a scene.
- **Data scenes start moving at once.** In `sayac`, `abKiyas`, `zamanRayi`, `malzemeBloklari`, `veriIzgara`, `noktaHarita`, `grafikLevha`, `belge`, `oranCubugu` the first timed event must come within 2.5 s of the scene start (the compiler rejects it otherwise). Cards: `pafta` ≤ 12 s, `kapak` ≤ 10 s, `asBuilt` ≤ 20 s on screen.
- **Never a still picture for more than 15 s.** Between two timed events (and from the last event to the scene end) at most 15 s may pass; a self-drawing chart counts as moving while it draws (3 s), a dial while it fills (2.2 s). Give each new fact in the narration its own timed event, or split the scene. `sokak` has no timed events, so keep it under 15 s. Dials (`sayac`) must start filling at least 3.2 s before the scene ends.
- **Stamps (`kase`)** always sit small in the top-right corner; `x`/`y` are ignored.
- **Show what the sentence claims.** A number → `malzemeBloklari`, `grafikLevha`, `oranCubugu`, `sayac`, `veriIzgara`. A place on the house → `isaretliEv`, `kesit`, `icMekan`. A cause moving through the building → `akis`, `gunesAcisi`, `katmanYakin`. A date or a rule → `belge`, `zamanRayi`. Old against new → `abKiyas`, `vurguSira`. Where in the country → `noktaHarita`.
- **Length.** A scene needs its minimum time (listed per type) and should rarely hold more than 30 s. A long scene must have timed events (several `acilar`, `isaretler`, `adimlar`…) so something changes every 4–8 s. Most scenes cover 1–4 units.
- **Variety.** Never the same type twice in a row. No type may be more than 30 % of the 3D scenes (`temelKesit` up to 50 %: it is the drawing for anything below ground; `tesisatKesit` up to 50 % in a plumbing video; `banyoElektrik` and `odaKesit` up to 65 % each in a video set in rooms). A full-length video uses at least 8 different types.
- **Hero moments.** Mark the cold-open reveal and at least one later topic-specific mechanism with `"rol":"kahraman"`. Good pairs are macro detail → full section, room → flow, exterior symptom → hidden construction. A generic chart or card is not a hero. Two heroes may not use the same scene type.
- **Text on screen is short.** Labels are captions, not sentences; every text field has a character limit and the draft is rejected when it overflows. The narration is already shown as subtitles, so never repeat a sentence as a label.
- **Only real figures.** A number, year, percentage or quotation may appear on screen only if the narration says it. `belge.alinti` must be a quotation the script actually attributes to that document; otherwise do not use `belge`.
- **Names for places.** Where a field takes a point, use an anchor name from section 5 instead of coordinates.

## 4. Scene types

House shapes used below: `kutu` (new flat-roof box, attached garage), `egimli` (new, single-slope roof with solar panel), `kirma` (older hip-roof house with eaves), `besik` (older gable-roof house with eaves), `ranch` (a postwar American ranch house: one storey, long and low under a shallow hip roof; in `sokak`, `vurguSira` and `abKiyas`).

### Skeleton cards

| type | min s | shows | `p` |
|---|---|---|---|
| `kapak` | 6 | cover sheet: title, sheet index, a house drawing itself | `baslik` (≤70, the video's question), `seri` (≤24, optional) |
| `pafta` | 4.2 | **rare full-screen** sheet card for a major turn: number, name, scale, scale bar, index | `no`* (≤5, "A-2"), `ad`* (≤14), `olcek`* (≤8, "1:100"), `alt` (≤44, what this sheet examines), `olcekEtiket` (≤8, "4 m") |
| `asBuilt` | 6 | closing: all sheets line up, the answer, an ANSWER stamp | `cevap`* (≤90, the answer in one line), `kase` (≤12, default "ANSWER") |

### Street and whole house

| type | min s | shows | `p` |
|---|---|---|---|
| `sokak` | 4 | a street of houses with road, pole, tree, car | `evler`* (3–9 house shapes, left to right), `aralik` (gap between houses in m, 1.2–10; small = tight new street), `agac`, `araba`, `direk` (true/false), `duvar` (false: no block garden walls in front of the older houses; use it for a 19th-century street) |
| `vurguSira` | 4 | a row of houses where chosen ones light up | `evler`* (3–7 of `{tip, vurgu, t, baca, metalBoru, pvc, kutuBaca}`; on `kirma` / `besik` the flags draw a brick chimney, a metal roof flue, two PVC wall pipes or a sided fireplace chase; `vurgu`: `turuncu` \| `kirmizi` \| `x` (crossed out) \| `soru` (question mark)), `etiket` (≤28), `iptal` (time: the `etiket` — the common answer — is struck through in red, at the words that reject it), `yakin` (true: the camera closes in on each highlighted house at its own `t` — chimney, roof pipe or wall pipes readable — and pulls back to the row at the end; use it when the narration names what to look for on each house) |
| `isaretliEv` | 4 | one house, numbered revision clouds on spots, labels beside the house | `ev` (shape), `baca` (`kirma` / `besik`: a brick chimney rising through the back roof slope above the ridge; mark anchor `baca`), `pvc` (`kirma` / `besik`: two white PVC furnace pipes sticking out low on the side wall; mark anchor `pvc`), `metalBoru` (`kirma` / `besik`: a thin metal flue pipe through the roof; anchor `metal-boru`), `kutuBaca` (`kirma` / `besik`: a siding-covered box (fireplace chase) up the right gable wall to above the roofline, with a metal cap; anchor `kutu-baca`), `tuglaOn` (`kirma` / `besik`: the front wall is a single layer of red brick veneer that turns 0.6 m round each front corner, while the sides and back stay siding; small dark weep holes sit along the bottom course and above the big front window — mark anchors `aglama` (bottom row) and `aglama-ust` (over the window) — the new house with a "brick face"; also in `abKiyas` `sol`/`sag` and `vurguSira` `evler`), `tuglaTum` (`kirma` / `besik`: all four walls brick — the old solid brick house; same places), `kisaSacak` (true, `besik` only: a NEW gable house — eaves cut to 0.3 m and the sloped gable edge almost bare; the default `besik` is the old house with deep eaves), `leke: {t}` (`besik` only: a dark rain streak grows down the gable wall from the top corner of the upper side window at `t`; point a mark at `leke`), `kar` (snow lying on the roof), `buz` (an ice ridge along the eave with icicles hanging below; `kar` and `buz` need `ev: "besik"`), `isaretler`* (1–4 of `{t, n, r, etiket, carpi}`; `n` = house anchor, `r` = cloud radius px 24–70, `etiket` ≤26, `carpi` true = struck out), `yakin` (≤6 camera keys `{t, n, olcek}`: at `t` the camera closes in on house anchor `n` from `olcek` × the full-frame distance, 0.15–1; a key without `n` goes back to the full frame — use it when the thing the narration names is small on the house: the pipes on the wall, the chimney top) |
| `abKiyas` | 6 | two houses on two plinths, A against B, with a value under each | `sol`*, `sag`* (`{ev, baslik ≤20, deger ≤14, t, kar, buz, baca, pvc}`; `baca` / `pvc` on `kirma` / `besik` draw a brick chimney / two PVC pipes on the side wall; `kar` = snow on that roof, `buz` = ice ridge + icicles at its eave, both only on `besik` and `kulube`), `tDeger` (when the values appear), `vurgu`: `sag` (default) \| `sol` \| `yok` (which side's value is written in red: put it on the side with the problem, e.g. the house with the ice, not the clean one), `hazir` true (the houses are already standing, no rise-up animation: use it when the same pair returns later in the video); `ev` also takes `kulube`: a small one-storey wooden garden shed (3 × 2.4 m) that stands much lower than a house, and `teras`: three narrow gable houses joined wall to wall (a British terrace) |
| `parselPlan` | 5 | the lot from straight above, the house footprint filled in | `pay` (extra band outside the wall in m, 0–1.5), `etiket` (≤14), `olcu` (≤10, a dimension text), `t0` (when the footprint fills) |
| `sinirDuzlemi` | 5 | two houses, the lot line and the sloped setback plane | `h0`, `egim` (height in m at the line, slope), `etiket` (≤26), `solSacak`, `t0` |

### Section and inside

| type | min s | shows | `p` |
|---|---|---|---|
| `kesit` | 4 | a two-storey **timber** house on short posts, cut open from the front, above ground only (no basement, no soil); optional rain and wet wall — use it for walls, floors, eaves and rain, never for foundations or basements (that is `temelKesit`) | `sacak` (eave depth m, 0–1.2), `kar` (snow on the roof, its thickness shows in section), `buz` (ice ridge at both eave ends, icicles hanging from the gutters), `ikinci: {sacak}` (a second house beside it to compare), `yagmur: {t, ruzgar}` (`ruzgar` true = wind-driven rain, steeply slanted so it strikes the left wall), `islak: {t, kuru}` (wall gets wet; `kuru` = dry height in m), `olcu: {t, metin ≤10}` (the EAVE DEPTH dimension under the eave, from the wall to the eave tip; never a wall or ceiling height), `baca` (true: a furnace on the ground floor, right back, and a brick chimney flue from it up through the roof; anchors `kazan`, `baca-ust`; a water heater stands beside the furnace and connects to the same flue, anchor `su-isitici`), `pvc` (true: the furnace with two white PVC pipes leaving through the right side wall; anchors `kazan`, `pvc-cikis`; with `baca` too = the furnace was replaced: a new, lower furnace vents through the PVC pipes and no longer touches the brick flue, whose base is sealed, so only the water heater still vents into the chimney — the orphaned water heater; `ikinci` also takes `baca` / `pvc` for the second house), `degisim: {t}` (with `baca`: at `t` the furnace is swapped on screen — the old furnace shrinks and turns pale, the brick flue's base seals, two PVC pipes grow out through the wall, and only the water heater still vents into the chimney; use it at the words "the furnace walks out / is swapped"), `somine` (with `baca`: a brick fireplace on the upper floor tied into the same flue; anchor `somine`), `metalBoru` (true: the furnace with a thin metal flue rising from it through the framing and out the roof, no brick; anchor `baca-ust`), `cerceve` (true: the back wall of the ground floor is open on its left half and shows the timber frame — studs about 16 in apart, a bottom plate and a doubled top plate; anchors `dikme`, `alt-plaka`, `ust-plaka`), `etiketler` (≤3 of `{t, n, metin ≤26, yon}`; `n` = section anchor) |
| `temelKesit` | 5 | **foundations below ground**: 1–3 houses cut open down into the soil, side by side — basement, crawl space, slab or a shallow strip footing — with a dashed frost line, water table and a depth dimension | `kolonlar`* (1–3 of `{tip, derinlik, baslik ≤22, kil, merdiven, tugla, t}`; `tip`: `bodrum` (full basement) \| `surunme` (crawl space) \| `doseme` (slab on grade) \| `serit` (shallow strip footing, British style); `derinlik` = footing depth below ground in m, 0.3–3.2; `kil` true = clay soil; `kaya` true = the footing bears on rock (rock layer under that house); `komur` true (basement only) = an old British coal cellar: brick cellar walls, the coal hole cover in the ground outside, a chute and a coal heap, no sofa; `kar` true = snow on the roof; `dolgu` true (serit only) = British trench fill: the narrow trench under each wall is solid concrete up to just below the ground; `sira` true = a British terraced house: attached neighbours on both sides and a pavement in front (with `komur`, the coal hole sits in that pavement); `yalitim` true (doseme/serit) = frost-protected shallow foundation: insulation boards on the footing face and as a wing in the ground; anchors of a `komur` column: `komur` (coal heap), `kapak` (coal hole cover outside), `oluk` (the chute); `taban` = the basement floor (or the ground floor when there is no basement); `merdiven` true = stairs into the basement; `tugla` true = brick house; `kat` 1 or 2 = storeys above ground (say 2 when the narration says two floors); `don` = this house's own frost depth in m (a dashed line under this house only — use it when the columns are in different climates; `donHatti` is one line across all of them; `donT` = when that line appears, at the words that name it); `t` = when that column draws; the first column must draw within 1.5 s), `donHatti: {derinlik, etiket ≤24, t}`, `su: {derinlik, etiket ≤24, t}`, `olcu: {kolon, metin ≤14, t, hedef}` (depth dimension on one column; with a `donHatti` it measures ground to the frost line, `hedef: "temel"` measures to the footing instead — the number in `metin` must be that depth), `etiketler` (≤4 of `{t, kolon, n, metin ≤24, isaret}`; `isaret` true also draws a revision cloud with a numbered delta on the anchor — use it whenever the narration says the drawing is marked up, circled or flagged; `n` = foundation anchor, `kolon` = 0-based column; the middle of three columns takes one label), `dis: {acilis, kar}` (cold open only: until `acilis` the house is seen CLOSED from outside — facade, windows, a front yard, snow if `kar` — then the facade fades and the section opens; open from outside at eye level like the reference channel, cut in when the narration goes inside), `cevap: {t, metin ≤32, iptal, bitis}` (the common answer as a line over the scene, struck through in red at `iptal` — use it instead of a separate card), `yakin` (cold open only, ≤16 camera keys `{t, kolon, n, olcek, dx, dy, goz}`; `goz` = camera height in m for an eye-level exterior shot; `n: "pencere"` = the basement window in the facade: at `t` the camera looks at that anchor from `olcek` × the full-frame distance, 0.15–1; `n: "genel"` = back to the full frame; follow the narration's eye — stairs, the room, then the seam — and end on `genel`), a label's `bitis` = when it fades (use it in a close-up when the eye moves on), `dikisVurgu: {t, kolon}` (the basement wall-floor seam is drawn in red around the room, at the words that name it) |
| `gunesAcisi` | 6 | section house, sun, a ray, the patch of light on the floor | `acilar`* (1–4 of `{t, aci, etiket ≤26, not ≤30}`; `aci` = sun height in degrees 10–85, `not` = caption such as "Winter noon"), `sacak`, `komsu: {t, aralik, h}` (a neighbour's wall appears `aralik` m away, `h` m tall, and blocks the ray) |
| `akis` | 5 | particles running along a route through the section house | `baca` / `pvc` (the section house shows the furnace with its brick flue and water heater / with its PVC pipes, as in `kesit`; route through `kazan`, `su-isitici`, `baca-ust`, `pvc-cikis`), `kar`, `buz` (snow and eave ice on the section house, as in `kesit`), `degisim: {t}` (with `baca`: the furnace swap as in `kesit`; end the furnace's exhaust route with its `bitis` at the same moment), `yollar`* (1–4 of `{noktalar, tur, boru, t, bitis, adet, hiz, etiket ≤22}`; `bitis` = the route, its pipe and label fade out; `noktalar` = 2–10 section anchors or `[x,y,z]` in order, `tur`: `su` \| `isi` \| `hava`, `boru` true draws a pipe) |
| `katmanYakin` | 5 | close-up of a wall or roof build-up as separate slabs with labels | `katmanlar`* (2–6 of `{ad ≤18, k, renk}`, outside to inside; `k` = real thickness in m; a layer without `ad` and `renk` is an air gap), `parcacik`: `su` \| `hava` (particles trying to pass) |
| `tesisatKesit` | 5 | **bathroom plumbing**: a two-storey house cut open from the front, a bathroom upstairs (and downstairs with `altBanyo`) with a basin and its U-shaped trap holding water, a toilet and a shower, sloping branch drains, the main vertical pipe (the stack) and its vent end above the roof; the buried drain is drawn as a dashed hidden line. One house frames the bathroom side large; two houses side by side compare | `kolonlar`* (1–2 of `{yerlesim, kolon, altBanyo, dus, gully, tugla, baslik ≤22, t}`; `yerlesim`: `tek-duvar` (all fixtures on one wall, short runs; default) \| `daginik` (fixtures scattered round the room, long runs); `kolon`: `ic` (stack inside the wall, out through the roof; default) \| `dis` (old British soil pipe on the outside wall, up past the eaves); `altBanyo` true = a second bathroom directly below on the same stack; `dus` false = no shower (old house); `gully` true = old London two-pipe layout: the basin waste goes out through the wall and down into a grated gully at ground level; `tugla` true = brick walls; `t` = when that house draws, the first within 1.5 s), `su` (≤3 of `{t, kaynak}`: water runs from `lavabo` \| `klozet` \| `dus` \| `hepsi` down the branches into the stack), `hava: {t}` (air rises up the stack and out of the vent end), `duvarVurgu: {t, kolon}` (the bathroom's back wall turns orange: the shared wet wall), `etiketler` (≤4 of `{t, kolon, n, metin ≤24, isaret, bitis}`; `n` = plumbing anchor; `isaret` draws a revision cloud), `kadraj`: `banyo` (one house: default) \| `ev` (whole house), `yakin` (≤8 camera keys `{t, kolon, n, olcek}`: close in on an anchor at `olcek` × the frame distance, 0.15–1; `n: "genel"` back to the frame) |
| `sifonDetay` | 5 | **2D detail drawing on cream paper** (a drawing-set detail sheet). `mod: "sifon"`: the U-shaped trap under a basin in section with its water seal (blue), the weir (dashed level line), the trap arm sloping to a vent tee; optional slope change, drop dimension and the failure case. `mod: "dallar"`: branch drains drawn to scale from one stack, each with its length (e.g. basin 1.7 m vs WC 6 m) | `mod`, `baslik` (≤40, small sheet heading), sifon mode: `cap` (≤10, pipe size "2 in"), `egim: {metin ≤22, t, son: {metin, t}}` (slope text; `son` = the arm gets steeper at `t` and its allowed length shortens), `uzunluk: {metin ≤12, t, son ≤12}` (arm length dimension; `son` = the shorter length after the slope change), `dusus: {metin ≤14, t}` (the arm's drop, equal to the pipe size), `asim: {t, metin ≤40}` (the arm runs too far: the vent opening drops below the weir, drawn in red), `emme: {t}` (rushing water pulls the seal down the arm), `hava: {t}` (air enters from the vent and the seal stays; only in the correct case, never together with `asim`), `etiketler` (≤4 of `{t, n, metin ≤22, bitis}`; `n`: `sifon` \| `su` \| `savak` (weir) \| `kol` (trap arm) \| `havalandirma` (vent) \| `kolon` (stack) \| `dusus`); dallar mode: `dallar`* (1–3 of `{ad ≤18, uzunluk m 0.2–12, cap ≤10, t}`) |
| `banyoElektrik` | 5 | **bathroom electrics**: one bathroom cut open from the front (basin with mirror, bath, ceiling light, door open to the landing); `ulke: "us"` has a wall switch beside the door and a GFCI socket with TEST/RESET beside the basin; `ulke: "uk"` has a ceiling pull-cord switch whose cord hangs inside the door and, with `tiras: true`, a shaver-only socket. The room is dim until the light event; then the cord is pulled (or the switch flips) and the lamp lights the room. Bath zones: 0 inside the bath, 1 above it up to 2.25 m, 2 the 0.6 m strip beyond; the cable is a dashed hidden line from switch to lamp. Two rooms side by side compare US and UK | `odalar`* (1–2 of `{ulke`* `us`\|`uk`, `tiras`, `baslik` ≤22, `t}`), `isik` (≤2 of `{t, oda}`: the lamp comes on at `t`; without it the light is on), `bolgeler: {t, oda, bitis, adim}` (zones fill one by one, `adim` s apart, default 1.4, hatched), `erisim: {t, oda, bitis}` (dashed arc in front of the bath: what a wet arm can reach from the tub), `kuvetAlani: {t, oda, bitis, kisa}` (US rule: red hatched volume over the tub only; `kisa: true` hatches only the inside of the bath, e.g. "nothing within the bath itself"), `plan: {t, oda, bitis}` (the ceiling lifts and the camera looks straight down: the room as a floor plan), `kablo: {t, oda}`, `odalar[].bugu` (fogged mirror), `etiketler` (≤4 of `{t, oda, n, metin ≤24, bitis, delta}`; `delta` 1–9 adds a numbered revision triangle at the anchor), `yakin` (≤8 of `{t, oda, n, olcek 0.15–1}`) |
| `kacakDetay` | 5 | **2D detail drawing on cream paper**: a GFCI (or RCD) box with live (brown) and neutral (blue) passing through one sensing ring, contacts, and the appliance; current dots go out on live and back on neutral. At `kacak.t` part of the current leaks through a dashed red path to the water pipe and earth, fewer dots come back, the ring turns red; at `acma.t` the contacts open and all current stops | `baslik` (≤40), `yuk` (≤16, the appliance, e.g. "Hair dryer"), `cihaz`: `gfci` (default) \| `rcd`, `akim: {metin ≤10, t}` (e.g. "10 A", shown out and back), `kacak: {t, metin ≤28}`, `acma: {t, metin ≤24}`, `etiketler` (≤4 of `{t, n, metin ≤24, bitis, delta}`; `delta` 1–9 adds a numbered revision triangle; `n`: `faz` live, `notr` neutral, `halka` sensing ring, `role` contacts, `yuk` appliance, `kacak` leak path, `toprak` earth) |
| `dugmeDetay` | 5 | **2D detail drawing on cream paper, 1:5**: a ceiling pull-cord switch cut open under a hatched ceiling slab — live cable in and switched cable out through the ceiling, two brass terminals with screws, fixed contact strips, the moving contact bridge on a toothed cam, the cord down through the case to its weight. At `cek.t` the cord is pulled, the cam turns and the bridge closes the contacts | `baslik` (≤40), `cek: {t}`, `kablolar: {giris ≤18, cikis ≤18, t}` (e.g. "Live in" / "To the light"), `etiketler` (≤4 of `{t, n, metin ≤24, bitis}`; `n`: `tavan` ceiling, `kutu` switch case, `kablo` cable, `vida` terminal screw, `kontak` contacts, `kam` cam, `ip` cord, `agirlik` cord weight) |
| `icMekan` | 4 | a cut-open room with furniture and people | `oda`: `oturma` (sofa, TV, lamp) \| `yatak` (bed, wardrobe), `pencere` (true/false), `isaretler` (≤3 of `{t, n, r, etiket ≤22, yon}`; `n` = room anchor) |
| `detayPafta` | 5 | **any mechanism as a 2D detail drawing on cream paper, built from primitives**: you place each part on a 0–100 grid (x across, y 0–56 down) — `tarama` hatched section, `kutu` box/case/pipe (text inside), `halka` ring or toothed cam, `vida` terminal screw, `toprak` earth symbol, `kablo` wire (live brown, neutral blue, earth green; dashed = hidden), `kontak` contacts (knife or bridge) that open/close at a time, `akis` dots running along a wire (stop when their contact opens), `olcu` dimension line, `yazi` text, `alev` a flickering burner flame, `termometre` a thermometer whose column drops and turns blue, `damla` water drops forming and falling. Parts appear at `t`, fade at `bitis`, turn red at `vurgu`, slide at `kaydir`. The compiler rejects parts that overlap, text that enters the subtitle band and, with a `baslik`, parts under the title that start above y 7.5 (the title band) | `baslik` (≤40), `ogeler`* (1–40 primitives, see section 5), `etiketler` (≤6 of `{t, n`* (`"<id>"` or `"<id>.<anchor>"`), `metin` ≤24, `bitis, delta, yon: sol \| sag \| ust \| alt}`; at most 4 on screen together) |
| `odaKesit` | 5 | **any room cut open from the front, furnished from the object library**: you set the room's size, door and window and place each object by name on a wall, the floor or the ceiling; two rooms side by side compare. Events: the light comes on (cord pulled or switch flipped; the room is dim before), hatched volumes on an object (inside, above, around, full column), a dashed reach arc, a dashed hidden cable from a switch to a light, a floor-plan view (the ceiling lifts and the camera looks down), close-ups and edge labels | `odalar`* (1–2 of `{baslik ≤22, t, tema: banyo \| kagit, genislik` 1.8–5 (inside width m, default 2.84), `derinlik` 1.6–4 (2.42), `yukseklik` 2.2–3.2 (2.5), `supurgelik` (true: a painted baseboard along the foot of the back and side walls, cut at the door; target `supurgelik`), `kapi`: `false` \| `{duvar: sol \| sag \| arka, z` (door centre, m from the back wall; `x` on the back wall), `genislik}` (default: left wall near the front), `pencere: {duvar, x \| z, genislik, alt, yukseklik}`, `nesneler`: list of `{nesne`*, `id, duvar: arka \| sol \| sag \| zemin \| tavan, x, z, y, hiza`, …state fields`}`), `isik` (≤2 of `{t, oda}`: the light comes on at `t`; without it the light is on), `alanlar` (≤6 of `{t, oda, nesne`* (object id), `kip: ic \| ust \| cevre \| sutun, renk: su \| camgobegi \| mor \| hata \| guvenli \| vurgu, hafif, yukseklik, pay, bitis}`), `yaylar` (≤2 of `{t, oda, merkez`* (target), `r, bitis}`), `kablolar` (≤2 of `{t, oda, bas`*, `bit`* object ids`}`), `plan: {t, oda, bitis}`, `etiketler` (≤4 of `{t, oda, n`* (target), `metin` ≤24, `bitis, delta}`), `yakin` (≤8 of `{t, oda, n` (target or `genel`), `olcek` 0.15–1`}`) |

### Hero mechanisms

These use the shared camera, projected anchors and edge-label columns. Use them for a memorable mechanism, not as decorative variety.

| type | min s | shows | `p` |
|---|---|---|---|
| `rontgenDetay` | 5 | a whole house with a projected inspection point and a dynamic circular X-ray inset | `icerik`: `duvar` (a stack of layer strips) \| `boru` \| `yalitim` \| `catlak` \| `cerceve` (a wall frame: bottom plate, doubled top plate, two studs, two sheets laid on their side, a red gap at the floor), `etiket`* ≤26, `t`, optional `katmanlar` (2–6 `{ad, renk}`), `vurgu` index, `ev`: `kutu` (flat roof, default) \| `besik` (British gable house), `hat` `{t, etiket ≤22}`: dashed line from the inspection point down through the house to a ground-floor box (consumer unit) |

### Evidence and numbers

| type | min s | shows | `p` |
|---|---|---|---|
| `revizyonNotu` | 4 | a sentence on paper: a revision cloud draws around it, a red line strikes it through, a new line is written underneath in red | `baslik` (≤30, small heading), `eski`* (`{metin ≤40, t}`; `t` = when the cloud draws), `cizgi` (`{t}`, when it is struck through), `yeni` (`{metin ≤40, t}`, the corrected line) |
| `belge` | 6 | a document on a desk; the camera closes in on one line, underlined in red | `yil`* (≤10), `baslik`* (≤40, the document's name), `alinti`* (≤58, the quoted line), `kaynak` (≤60), `t` (when the underline draws) |
| `malzemeBloklari` | 6 | two stacks of blocks, two years or two cases, with a big multiplier | `sol`*, `sag`* (`{etiket ≤12, adet 1–120}`; one block = one unit you choose, e.g. 100 ft²), `carpan` (≤8, "×1.6"), `tSol`, `tSag`, `tCarpan` |
| `veriIzgara` | 5 | a grid of small houses; a share of them changes colour step by step | `adimlar`* (1–5 of `{t, oran 0–1, yil ≤10, etiket ≤10, not ≤34}`), `baslik` (≤34), `satir`, `sutun` (4–12), `renk` |
| `oranCubugu` | 6 | a house with a segmented bar in front (shares of 100) | `ev`, `baslik` (≤40), `parcalar`* (2–5 of `{ad ≤14, oran, renk, t}`; shares must add up to 100) |
| `grafikLevha` | 6 | a standing board on which a line or bar chart draws itself | `baslik`* (≤40), `xler`* (2–8 labels ≤8), `degerler`* (same count), `ymax`, `birim` (≤10), `tur`: `cizgi` \| `cubuk`, `vurgu` (index of the point to highlight), `t0` |
| `zamanRayi` | 6 | a wooden rail with year ticks, event posts and period bands | `bas`*, `son`* (first and last year), `adim` (tick step), `olaylar`* (1–5 of `{yil, t, etiket ≤20}`), `bantlar` (≤3 of `{bas, son, t, etiket ≤20, renk}`) |
| `sayac` | 6 | one to three dials that fill to a value | `kadranlar`* (1–3 of `{deger, max, birim ≤8, etiket ≤22, t}`) |
| `noktaHarita` | 5 | dot map of the USA or Britain, regions lighting up | `harita`: `abd` \| `britanya`, `bolgeler`* (1–5 of `{lon: [min,max], lat: [min,max], poligon, t, etiket ≤16, renk}`; `poligon` = 3–40 `[lon, lat]` corners tracing real state borders, instead of a box — use it for census regions (Midwest, South Atlantic, New England…) so no state is cut in half; the coast side may run out to sea (only dots on land are drawn); leave `lon`/`lat` out for the whole country; a box inside an earlier box keeps its own dots and its own label, e.g. England then southern England; the same box given twice replaces the label) |

`*` = required. Limits such as ≤26 are characters.

## 5. Anchors

**House anchors** (`isaretliEv.isaretler[].n`) — depend on `ev`:

- `kutu`: `pencere-ust-sol`, `pencere-ust-sag`, `garaj-kapisi`, `on-kapi`, `yan-pencere-ust`, `yan-pencere-alt`, `yan-bahce` (the strip of ground beside the house), `cati`, `dis-unite` (outdoor AC unit)
- `egimli`: `pencere-ust-sol`, `pencere-ust-sag`, `garaj-kapisi`, `on-kapi`, `yan-pencere-ust`, `yan-pencere-alt`, `yan-bahce`, `gunes-paneli`
- `kirma`, `besik`: `pencere-ust-sol`, `pencere-ust-sag`, `pencere-alt`, `on-kapi`, `yan-pencere-ust`, `yan-pencere-alt`, `sacak` (eave), `cati`, `yan-bahce`; `besik` also: `egik-kenar` (the sloped gable-end roof edge, the rake), `yan-duvar-ust` (the upper gable wall just under that edge), `leke` (the streak under the upper side window; needs `leke`)

**Section anchors** (`kesit.etiketler[].n`, `akis.yollar[].noktalar`): `dis-duvar-sol`, `dis-duvar-sag`, `ic-duvar-sol`, `ic-duvar-sag`, `arka-duvar-ust`, `arka-duvar-alt`, `zemin-kat` (ground floor slab), `ust-kat` (upper floor slab), `tavan`, `cati-sol`, `cati-sag`, `mahya` (ridge), `sacak-ucu-sol`, `sacak-ucu-sag`, `temel` (foundation) The roof anchors (`cati-sol`, `cati-sag`, `mahya`, `sacak-ucu-*`) sit just under the roof deck inside the attic, so a route through them shows air sliding up under the deck from eave to ridge; `tavan` is just under the ceiling joists.

**Foundation anchors** (`temelKesit.etiketler[].n`, per column): `dikis` (the seam where wall meets floor), `temel` (the footing), `duvar` (foundation wall), `doseme` (ground floor), `oda` (the basement room, or the ground-floor room), `bosluk` (the crawl gap; `surunme` only), `havalandirma` (vent), `zemin` (the ground surface beside the house), `don-hatti` (needs `donHatti`), `ev` (the house above), `merdiven` (needs a `bodrum` with `merdiven: true`)

**Plumbing anchors** (`tesisatKesit.etiketler[].n`, `yakin[].n`): `lavabo` (basin), `sifon` (the trap under the basin), `klozet` (toilet), `dus` (shower), `kolon` (the stack), `cati-boru` (the vent end above the roof or eaves), `dal` (the basin's branch drain), `gully` (needs `gully: true`), `banyo` (the room), `alt-banyo` (needs `altBanyo: true`), `zemin` (ground beside the house), `kanal` (the buried drain, dashed)

**Bathroom electrics anchors** (`banyoElektrik.etiketler[].n`, `yakin[].n`): `dugme` (the switch: US wall switch, UK ceiling pull switch), `ip` (the pull cord, UK), `ip-ucu` (the cord's end weight, UK), `tavan-dugme` (the ceiling switch box, UK), `lamba` (ceiling light), `priz` (US GFCI socket; UK only with `tiras: true`), `kuvet` (the bath), `kapi` (the door), `lavabo` (basin), `bolge0` / `bolge1` / `bolge2` (bath zones; need `bolgeler` on that room), `oda` (the room), `erisim` (the reach arc; needs `erisim`), `kuvet-alani` (the US tub space; needs `kuvetAlani`), `kuvet-ici` (inside the bath), `ayna` (the mirror)

**Room anchors** (`icMekan.isaretler[].n`): `tv`, `kanepe`, `pencere`, `lamba`, `arka-duvar`, `sol-duvar`, `zemin` (living room); `yatak`, `dolap`, `pencere`, `arka-duvar`, `sol-duvar`, `zemin` (bedroom)

**Room section** (`odaKesit`). Positions are in metres: `x` across the room from its centre (+ = right), `z` out from the back wall, `y` the height of the object's base above the floor (a wall object: its centre). Back-wall objects use `x`, side-wall objects use `z`, ceiling objects and free-standing floor objects use both. `hiza` snaps an object into a corner instead: on the back wall `sol` \| `orta` \| `sag`, on a side wall `arka` \| `orta` \| `on`. Leave `y` out to get the object's normal height. **Targets** (`etiketler[].n`, `yakin[].n`, `yaylar[].merkez`): `"<id>"` (the object's default anchor), `"<id>.<anchor>"`, `"alan<k>"` (the k-th entry of `alanlar`), `"yay<k>"` (top of the k-th arc), `kapi` (the door opening, at mid height, on the room side), `pencere`, `supurgelik` (the baseboard on the back wall; the room needs `supurgelik: true`), `oda`. **Area kinds** (`alanlar[].kip`) on an object: `ic` inside it (a bath's water space), `ust` the space above it up to `yukseklik` (2.25 m), `cevre` a strip `pay` wide (0.6 m) round its open sides up to `yukseklik`, `sutun` its footprint from the floor to `yukseklik` (2.3 m). UK bath zones = `ic`, `ust`, `cevre` on the bath, a few seconds apart; the US "tub space" = `sutun` with `renk: hata`, `hafif: true`. A label on `alan<k>` or `yay<k>` must come after that area or arc appears.

```json
{"birim": 12, "tip": "odaKesit", "p": {
  "odalar": [{"baslik": "Britain", "nesneler": [
    {"nesne": "kuvet", "duvar": "arka", "hiza": "sag"}, {"nesne": "lavabo", "duvar": "arka", "x": -0.95},
    {"nesne": "ayna", "duvar": "arka", "x": -0.95, "bugu": true}, {"nesne": "klozet", "duvar": "sol", "z": 0.97},
    {"nesne": "tavan-lambasi", "duvar": "tavan", "x": 0, "z": 1.12}, {"nesne": "cekme-ip", "duvar": "tavan", "x": -1.1, "z": 1.77}]}],
  "isik": [{"t": "b13+0.4"}],
  "alanlar": [{"t": "b14", "nesne": "kuvet", "kip": "ic"}, {"t": "b14+1.4", "nesne": "kuvet", "kip": "ust", "renk": "camgobegi"}],
  "etiketler": [{"t": "b12+1", "n": "cekme-ip.ip", "metin": "Pull cord"}, {"t": "b14+0.3", "n": "alan0", "metin": "Zone 0"}],
  "yakin": [{"t": "b12+0.5", "n": "cekme-ip.ip-ucu", "olcek": 0.4}, {"t": "b14", "n": "genel"}]}}
```

A room that comes back in several scenes can be written once under `varliklar` (`{"banyo": {"tipler": {"odaKesit": {"odalar": [...]}}}}`) and used with `"varlik": "banyo"`.

**Detail sheet** (`detayPafta.ogeler`). The sheet is a grid: `x` 0–100 from the left edge, `y` 0–56.25 from the top (1 unit = 19.2 px; both axes the same scale). Keep text above `y` 42.8 (the subtitle band) and out of the top-left corner (`x` < 32, `y` < 6.8, the section strip). Parts are drawn in list order (later on top). Two parts that are on screen together must not overlap unless one sits fully inside the other (a screw inside the case, a ring inside the device box); lines (wires, contacts) may run into boxes but never across text. Every part takes `tur`*, `id` (needed to label it or refer to it), `t` (appears; without it the part draws with the sheet), `bitis` (fades), `vurgu: {t, bitis}` (turns red), `kaydir: {t, dx, dy, bitis}` (slides by dx/dy units and comes back at `bitis`; on a `kablo` only its last point moves — a pulled cord).

| `tur` | fields | anchors |
|---|---|---|
| `tarama` | `x, y, g, h`* (top-left, width, height), `aci` hatch angle (45), `aralik` hatch spacing (1.15), `delikler` gaps `[[x0, x1], …]` (where something passes through), `dolgu` | `merkez` `ust` `alt` `sol` `sag` |
| `kutu` | `x, y, g, h`*, `kose` corner radius, `kesikli` dashed outline, `dolgu`: `yok` \| `kagit` \| `kagitKoyu` \| `beyaz` \| `pirinc` \| `ip` \| `acik` \| `su`, `renk` outline, `kalinlik` px, `metin` ≤32 centred inside (shrinks to fit), `stil` | `merkez` `ust` `alt` `sol` `sag` |
| `halka` | `x, y, rx`*, `ry` (ellipse), `renk`, `kalinlik`, `dolgu`, `dis` teeth (a cam), `don: {t, aci}` turns by `aci` degrees | `merkez` `ust` `alt` `sol` `sag` |
| `vida` | `x, y`* centre, `g` width (2.7) | `merkez` |
| `toprak` | `x, y`* (top bar), `g` width (5.2) | `merkez` |
| `kablo` | `yol`* points `[[x, y], …]` (2–16), `renk`: `faz` live \| `notr` neutral \| `toprak` earth \| `hata` red \| `su` \| `grafit` \| `pirinc` brass \| `ip` cord, `kalinlik` px (7), `kesikli` dashed (hidden) | `orta` `bas` `bit` |
| `kontak` | `a, b`* the two ends `[x, y]`, `bicim`: `bicak` knife (the blade lifts from `a`) \| `kopru` bridge (a bar under both pads, `aralik` below them when open, optional `sap` stem point), `acik` starts open, `ac` / `kapa` times, `renk`, `kalinlik` | `merkez` `a` `b` |
| `akis` | `kablo` (id of a wire to run along) or `yol`, `renk`, `adet` dots (7), `hiz` units/s (8.3), `geri` reverse, `kontak` (id: dots stop when it opens), `dur` time, `seyrel: {t, adet}` fewer dots from `t` | `orta` |
| `olcu` | `a, b`*, `metin`*, `kayma` offset of the line from the points | `orta` |
| `yazi` | `x, y`* (y = centre of the line), `metin`* ≤32, `stil`: `baslik` \| `mono` \| `kalin` \| `vurgu` (red, bold) \| `not`, `boy` px, `renk`, `hiza`: `sol` \| `orta` \| `sag` | — |
| `alev` | `x, y, g, h`* (the box the flame fills; it rises from the bottom edge and flickers) | `merkez` `ust` `alt` `sol` `sag` |
| `termometre` | `x, y, g, h`* (bulb at the bottom), `seviye` 0–1 column height (0.85), `dusus: {t, seviye}` the column falls to `seviye` over ~2 s and turns from red to blue (exhaust cooling) | `merkez` `ust` `alt` `sol` `sag` |
| `damla` | `x, y, g, h`* (drops form at the top edge and fall to the bottom, looping), `adet` drops side by side (3) — condensation, a drip | `merkez` `ust` `alt` `sol` `sag` |

```json
{"birim": 40, "tip": "detayPafta", "p": {"baslik": "Inside the RCD", "ogeler": [
  {"tur": "kutu", "id": "rcd", "x": 9, "y": 16, "g": 31, "h": 23, "kesikli": true, "renk": "grafitAcik"},
  {"tur": "kablo", "id": "faz", "yol": [[5, 22.4], [14, 22.4]], "renk": "faz"},
  {"tur": "kontak", "id": "k", "a": [14, 22.4], "b": [18, 22.4], "renk": "faz", "ac": "b41+1"},
  {"tur": "kablo", "id": "hat", "yol": [[18, 22.4], [77, 22.4]], "renk": "faz"},
  {"tur": "halka", "id": "halka", "x": 29, "y": 27.9, "rx": 2.4, "ry": 8.6, "kalinlik": 13, "vurgu": {"t": "b40+2", "bitis": "b41+1"}},
  {"tur": "kutu", "id": "yuk", "x": 77, "y": 19, "g": 12.5, "h": 17, "kose": 0.9, "dolgu": "kagitKoyu", "metin": "Shower"},
  {"tur": "akis", "kablo": "hat", "renk": "faz", "kontak": "k"},
  {"tur": "yazi", "t": "b41+1", "x": 29, "y": 41, "metin": "Power cut", "stil": "vurgu"}],
  "etiketler": [{"t": "b40+0.5", "n": "halka.ust", "metin": "Sensing ring", "yon": "ust"}, {"t": "b41+1.3", "n": "k", "metin": "Contacts open", "yon": "ust"}]}}
```

<!-- NESNELER:BAS (araclar/nesne-katalog.mjs --yaz üretir; elle düzenleme) -->

**Room objects** (`odaKesit.odalar[].nesneler[].nesne`). Size is width × height × depth in m (depth = out from the wall). An object's anchors are named `"<id>.<anchor>"`; `"<id>"` alone is its default anchor. The id is the object name unless you give `id` (needed only for a second object of the same kind in one room).

| object | what it is | goes on | size m | anchors | state fields |
|---|---|---|---|---|---|
| `kuvet` | a 1.7 m bath with a tap at the right end | floor (`arka` / `sol` / `sag` wall behind it, or `zemin`), default y 0 | 1.70 × 0.75 × 0.75 | `on` (default) front face of the bath; `ic` inside the bath; `ust` the rim, top centre; `erisim` where a bather's shoulder is (centre of a reach arc); `musluk` the tap | `su` water level 0..1 |
| `lavabo` | a wall-hung basin with a tap and the U-shaped trap under it | wall (`arka` / `sol` / `sag`), default y 0 | 0.60 × 0.67 × 0.48 | `on` (default) front of the basin; `ust` the basin bowl; `musluk` the tap; `sifon` the trap under the basin | `su` water held in the trap 0..1 (default 1) |
| `ayna` | a mirror on the wall; bugu: true fogs it over until the light is on | wall (`arka` / `sol` / `sag`), default y 1.525 | 0.56 × 0.65 × 0.05 | `yuz` (default) the mirror glass; `merkez` the mirror centre | `bugu` fogged mirror |
| `klozet` | a toilet with its cistern against the wall | floor (`arka` / `sol` / `sag` wall behind it, or `zemin`), default y 0 | 0.44 × 0.84 × 0.64 | `on` (default) front of the bowl; `ust` the seat; `rezervuar` the cistern | — |
| `cekme-ip` | UK ceiling pull-cord switch: a small box on the ceiling, a cord hanging to about 1 m with a weight at the end; pulled when the light event comes | ceiling (`tavan`) | 0.11 × 0.07 × 0.11 | `ip` (default) the cord, half way down; `ip-ucu` the weight at the end of the cord; `kutu` the switch box on the ceiling; `dugme` the switching parts in the box | `ipUcu` height of the cord end above the floor, m (default 1.05) |
| `duvar-dugmesi` | a US plate light switch (toggle up = on); flips when the light event comes | wall (`arka` / `sol` / `sag`), default y 1.2 | 0.10 × 0.15 × 0.04 | `dugme` (default) the toggle | — |
| `gfci-priz` | a US GFCI socket: two outlets and red TEST / black RESET buttons | wall (`arka` / `sol` / `sag`), default y 1.05 | 0.07 × 0.12 × 0.02 | `priz` (default) the socket face | — |
| `tiras-prizi` | a UK shaver-only socket (two round pins) | wall (`arka` / `sol` / `sag`), default y 1.45 | 0.14 × 0.09 × 0.02 | `priz` (default) the socket face | — |
| `tavan-lambasi` | a flat round ceiling light; lights the room at the light event | ceiling (`tavan`) | 0.40 × 0.07 × 0.40 | `lamba` (default) the light; `merkez` the light centre | — |
| `ocak` | a 50 cm freestanding electric cooker: four-ring hob on top, oven door with a window, a row of dials at the front — CC0 model by Kuutti Siitonen (Poly Haven), <https://polyhaven.com/a/electric_stove> | floor (`arka` / `sol` / `sag` wall behind it, or `zemin`), default y 0 | 0.50 × 0.86 × 0.65 | `on` (default) the oven door; `ust` the hob on top; `dugmeler` the row of dials | — |
| `dolap` | a 1.2 m painted wooden cabinet: two doors below, two drawers on top — CC0 model by Kirill Sannikov (Poly Haven), <https://polyhaven.com/a/painted_wooden_cabinet> | floor (`arka` / `sol` / `sag` wall behind it, or `zemin`), default y 0 | 1.20 × 1.18 × 0.62 | `on` (default) the left door; `ust` the top; `cekmece` the left drawer | — |

<!-- NESNELER:SON -->

## 6. Before you answer, check

1. Scene 0 starts at unit 0, is a 3D `kahraman` scene on the concrete mystery; `kapak` comes once after that cold open; the last scene is `asBuilt`.
2. `bolum.ust` sheet numbers run A-1, A-2…, scales shrink, and section changes happen on moving 3D scenes. Full-screen `pafta` cards are sparse.
3. No type twice in a row; no type above 30 %.
4. Every `"bN"` belongs to the scene it is written in.
5. Every label fits its limit and says something the narration does not already say word for word.
6. Every figure on screen is spoken in the narration.
