// The browser tests skip when Chrome is missing (handy on a laptop). In CI that would turn every browser proof into a
// silent pass, so CI must have Chrome.
import { expect, test } from "bun:test";
import { which } from "bun";

test.skipIf(!process.env.CI)("CI has google-chrome, so the browser tests really run", () => expect(which("google-chrome")).toBeTruthy());
