// Every test starts with the whole layout budget of a page. A test that lays out a scene outside parse() spends the module's own
// budget (core/stage-budget.ts), and the test files of one CI shard share a process: the later ones were refused for the work of the
// earlier ones, so adding any test file, which deals the files anew, could turn a shard red.
import { beforeEach } from "bun:test";
import { beginDocument } from "../src/core/stage-budget";

beforeEach(() => { beginDocument(); });
