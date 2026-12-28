// Proof builds only: give baseline and candidate the same existing random glossary IDs.
// Run as a Bun --preload for each site build. This never enters the shipped renderer or client.
let seed = 0x5eed1234;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 0x100000000);
