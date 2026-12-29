# Phone setup-cost attribution

[Completed run](https://github.com/ProtoDurian/durian-markdown/actions/runs/52450844276): ten alternating rounds on one standard free GitHub runner, Chrome 159.0.8154.58, width 390 and CPU throttling 6. Nearest-rank quantiles. The original release code, a fixed synthetic host div/pre/code slot and the same 0.13.0 stylesheet are used in every lane. All samples have 620 elements and zero figures.

The build omits selected hook calls/provider wrappers in memory. No library source file is changed; none of these omissions preserves the complete feature contract or is a proposed production fix.

| Diagnostic build | Runs | Draw p50 / p90 ms | Chrome script p50 / p90 ms | Chrome style p50 / p90 ms | Chrome layout p50 / p90 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| old062 | 10 | 376.1 / 415.0 | 1.7 / 2.1 | 49.0 / 54.3 | 107.3 / 124.8 |
| base070 | 10 | 423.9 / 436.2 | 7.7 / 11.0 | 45.4 / 55.3 | 109.3 / 117.3 |
| no-table070 | 10 | 386.1 / 416.8 | 1.1 / 2.0 | 52.9 / 55.2 | 112.0 / 120.3 |
| base013 | 10 | 445.3 / 468.0 | 23.8 / 27.9 | 47.8 / 53.4 | 111.2 / 114.9 |
| no-table013 | 10 | 420.9 / 432.9 | 7.0 / 7.8 | 48.4 / 53.8 | 103.4 / 113.3 |
| no-pause013 | 10 | 441.8 / 456.4 | 24.2 / 27.2 | 47.4 / 52.4 | 110.0 / 116.7 |
| no-speed013 | 10 | 426.7 / 439.7 | 23.2 / 29.1 | 46.7 / 57.7 | 110.4 / 116.8 |
| no-table-pause013 | 10 | 427.0 / 447.7 | 6.2 / 8.1 | 50.2 / 55.2 | 108.9 / 117.4 |
| base013-control | 10 | 441.8 / 454.0 | 22.9 / 27.0 | 47.6 / 52.0 | 107.6 / 110.8 |

Paired unchanged 0.13.0 control differences, abs(A-B)/mean(A,B): p50 2.5%, p90 8.6%, maximum 10.6%.

Table-hint setup accounts for a 37.8 ms p50 difference in 0.7.0 and 24.4 ms in 0.13.0; the speed scope accounts for 18.6 ms in 0.13.0. Omitting the pause hook gains 3.5 ms, equal to the difference between unchanged lane medians; that is inconclusive. Combined table/pause omission is slower than table-only omission, so the effects must not be added as independent contributions.

Drawing totals time each synchronous mount and forced layout. Chrome metrics span parsing, mount, intervening tasks and a 300 ms settle interval. They have different boundaries; their medians cannot be added to reconstruct the drawing total.

Future repairs to test separately: batch table size reads before writes or initialize near the view; create speed scopes only where players exist. Preserve table sizing/resize/scroll hints, accessibility, print, dynamic content and player scope/speed semantics. These proposals are planned after 0.13.3; no implementation is included here.

[Raw samples](github-phone-raw.json), [summary](github-phone-summary.json), [browser and byte hashes](github-phone-metadata.json), [diagnostic variants](github-phone-variants.json), [control noise](github-phone-noise.json), [reproduction](../../scripts/phone-effects/README.md).
