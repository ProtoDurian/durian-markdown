#!/usr/bin/env bun
// Writes src/ui/hold.css from the ladder in src/ui/hold.ts (pass 21k, the height hold). test/hold.test.ts keeps the two equal.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { holdCss } from "../src/ui/hold";
writeFileSync(join(import.meta.dir, "../src/ui/hold.css"), holdCss());
console.log("src/ui/hold.css written");
