# Pantry pictures

One picture per pantry item, in two styles, for the inventory card:

- **cream**: studio shot on a warm cream backdrop, used in light mode.
- **tint**: the same item on a dark tint of its family colour (produce sage, dairy slate, meat rose...), used in dark mode.

## Where things are

| What | Where |
|---|---|
| Catalogue (keys, names en/es, family, FoodKeeper ids) | `services/inventory-service/app/data/pantry_pictures.json` |
| Item name to picture | `services/inventory-service/app/pictures.py` (`picture_key`, computed into `ItemResponse.picture_key`) |
| Tests, including the traps | `services/inventory-service/tests/test_pictures.py` |
| Catalogue and prompt builder | `scripts/pictures/build_catalog.py` |
| Renderer (ComfyUI API) | `scripts/pictures/gen.py` |

## Provenance

- **Items:** USDA FSIS FoodKeeper (CC0) product names from `foodkeeper.json`, plus common extras and household
  basics: 522 items in the catalogue (2 withheld after review), each drawn in two styles.
- **Model:** FLUX.2 klein 4B, distilled (Black Forest Labs, Apache-2.0), from `Comfy-Org/Flux-2-Klein-4B`:
  `flux-2-klein-4b.safetensors`, text encoder `qwen_3_4b_fp4_flux2.safetensors`, VAE `flux2-vae.safetensors`.
  Run locally in ComfyUI on a single GPU, about 4 s a picture.
- **Settings:** 1024x1024, 4 steps, euler, CFG 1, negative = ConditioningZeroOut of the positive (ComfyUI's
  `image_flux2_klein_text_to_image` distilled template), seed 11 for every picture.
- **Prompt:** `build_catalog.py` (the templates and every per-item description are in that file). Each picture is
  ours: no stock photos, no third-party terms.

## Rebuilding

```bash
python3 scripts/pictures/build_catalog.py services/inventory-service/app/data/foodkeeper.json catalog.json prompts.json
# with ComfyUI on 127.0.0.1:8188 and the three model files in its models folder:
python3 scripts/pictures/gen.py prompts.json full      # resumable: skips pictures that already exist
# then convert each PNG to WebP into services/web-ui/public/pictures/v1/{cream,tint}/<key>.webp
```

Every picture is reviewed by eye before it ships: no text or logos, the right item, nothing warped, nothing that
looks AI-made. Lessons from the first review:

- One container per food. "In a dish, or in a jar" drew a jar inside a bowl.
- Poultry must say "plucked, ready to cook", or the model draws a live bird.
- Canned goods must say "plain unprinted tin", or the tin carries a picture of its contents.
- FoodKeeper's keyword lists are not reliable for matching ("lemon" sits on chiffon pies), so `pictures.py` uses
  item names plus a reviewed alias list instead.

## "Wrong picture" reports

The item page has **Wrong picture** (reasons: not this item, looks off). It hides the shipped picture on that one item
and stores a row in `picture_reports` (item name, picture key, reason; no person). Nothing is sent anywhere and nothing
changes on its own: read the reports in your own database, and fix the catalogue (an alias, a new item, a re-render,
or `withheld`) if you like:

```bash
docker exec pantrypal-postgres psql -U <user> -d <db> -c \
  "select picture_key, reason, count(*), array_agg(distinct name) from picture_reports group by 1,2 order by 3 desc"
```

## Licence

Item pictures drawn with FLUX.2 klein 4B (Apache-2.0) from USDA FoodKeeper names (CC0). They ship under this
repository's licence.
## v2: Gouache (2026-12-14)

The team picked style B, Gouache, from the 2026-12-13 picture-style page (`pantrypal/docs/design/2026-12-13-picture-styles/`
in the monorepo) to replace the AI studio photos. v2 is **one picture per item for both themes**: a flat gouache painting on
warm cream (`#FAF6F0`), so dark mode shows it as a cream tile. Served at `/pictures/v2/<key>.webp` (512 px, WebP q82).
v1 (cream + tint photos) stays on the server for phone builds that still ask for it; lemon and quail were added to v1 as
copies of their v2 picture so an older phone never asks for a missing file.

- **Model and settings:** as v1 (FLUX.2 klein 4B, 4 steps, euler, CFG 1), 1024 px, seed 11. Prompt template in
  `gouache_gen.py` (`STYLE`); the subject of each item is the v1 subject from `build_catalog.py`.
- **Review:** every picture was checked by eye on a labelled sheet. 39 weak items were redrawn with a better subject and
  the best of 3 to 6 seeds; `gouache_overrides.json` records each one's subject and chosen seed (sports_drink carried a
  cola-style logo, rice was a milk bottle, yuzu a bottle, and several raw meats looked cooked).
- **Catalogue:** `lemon` is a new item (lemons used to get the citrus picture, an orange); `quail` is no longer withheld;
  `macadamias` stays withheld (no render read as macadamias), so its card draws the category icon.
- **Other tools tried:** Codex and Antigravity (Nano Banana) drew more accurately on a 20-item comparison, but the team
  kept FLUX: free, local, and the same model as the ~6,000 recipe pictures, so the whole app has one illustrator.
- **Caching:** files under `/pictures/` are cached as immutable. Never change a shipped picture in place; a changed set
  is a new version folder.
