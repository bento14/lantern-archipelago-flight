// Lantern Archipelago — hand-in program (Node 22+, standard library only).
//
// The grader runs this file from the repository root. It copies the
// playable game (game/) and the maker's screenshots (screenshots/) into
// the output directory — /output in the grader, $MAKEFUN_OUTPUT_DIR when
// run locally — then writes dossier.json using buildDossier from the
// kit's vendor/makefun-game.ts, which is included unchanged.
//
// To play instead: serve game/ with any static HTTP server and open
// index.html in desktop Chrome. No network, no build step, no assets:
// terrain, aircraft, instruments and sound are all drawn and synthesised
// by the game's own code.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Preflight: fail loudly rather than hand in a hollow entry. The game
// entry page must exist and the screenshot set must hold 3 or 4 images,
// because the first by name becomes the cover the judge sees.
const entryPage = join(repoRoot, "game", "index.html");
if (!existsSync(entryPage)) {
  console.error("Lantern Archipelago: game/index.html is missing — nothing to hand in.");
  process.exit(1);
}
const shotsDir = join(repoRoot, "screenshots");
const shotFiles = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name)).sort()
  : [];
if (shotFiles.length < 3 || shotFiles.length > 4) {
  console.error(
    `Lantern Archipelago: screenshots/ must hold 3 or 4 images, found ${shotFiles.length}.`,
  );
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, "game"), join(outputDir, "game"), { recursive: true });
mkdirSync(join(outputDir, "screenshots"), { recursive: true });
for (const name of shotFiles) {
  cpSync(join(shotsDir, name), join(outputDir, "screenshots", name));
}

// Caps from the competition rules: the dossier text budget shapes how
// much source the judge reads whole; the rest refuse an entry outright.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(
    `Lantern Archipelago: game/, ${shotFiles.length} screenshots and dossier.json ` +
      `(${dossier.length} bytes) written to ${outputDir}`,
  );
} catch (err) {
  console.error(
    "Lantern Archipelago: dossier refused:",
    err instanceof Error ? err.message : err,
  );
  process.exitCode = 1;
}
