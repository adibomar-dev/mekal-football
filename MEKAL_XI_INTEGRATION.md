# Mekal XI renderer assets

Extract public/ into the project root (merge, do not replace existing public files). Original Pixel Football CC0 licence and README retained. Original README describes the full pack; this is a subset. props.json and Stadium_Info.json are filtered to included files.

Use manifest.json for paths and team kit defaults. Male layers only for initial prototype; no player appearance inference. Use default Body_Male_Medium, Short_Black hair, Boots_Black unless explicitly configured. Select contrasting kits for both teams and keepers.

Phaser: lazy-load only on match route; pixelArt true, nearest filtering. Character sheets 48x48, 6 columns; frame index = row*6+column. Use actual rows, per-frame ms, loop flags and zero-based contact_frame from characters.json. Layer order from original metadata; feet origin (24/48,44/48). Cache composited textures, depth-sort by feet Y. Do not load every asset in manifest.

Horizontal stadium unchanged; pitch bounds (288,352) to (2368,1712), 104x68m. Map normalized coordinates to these bounds, not full image. Stadium already includes goals; avoid duplicate overlays. Ball classic 10x10, 8 frames.

Prototype only: 22 players, automatic scripted build-up/pass/run/shot/save or goal, camera follow, pause/resume and replay. Score and commentary update at event playback time, never ahead. No audio, no server storage, no engine rewrite. Renderer consumes events; never decides outcomes. Keep renderer interface independent of Phaser for future 3D. No browser automation or unrelated refactors. User manually tests.
