---
title: track
roles:
  client: c1
  server: c2
  store: c3
  job: c4
  cache: c5
  ops: c6
  plain: c0
format: 12
---

## Animation: a phase strip and swapped panels

**Use it when:** one thing goes through a fixed list of phases in order, and each step shows what happens in one phase.

**Not when:** the phases overlap or their lengths matter; use [time](#animation-time). Not when you plan weeks of work ahead, with dates and what waits for what; use a [Gantt](#gantt).

**Real example:** a package in one repo of 40 packages going through a build: resolve, cache lookup and publish.

A `track:` is a strip of phases, coloured by role; `at` puts each step on it, and `carry:` follows the step. A panel (`grid`, `rows`, `map`, `list`) shows only in its step, in one region as tall as the tallest, so the page does not jump. A grid item ends with a verdict, `[+ kept]` or `[- why]`.

**Shows:** A `track:` strip of phases, panels that swap in each step, and `carry:`.

```animation
layout: track
track job fetch, resolve | cache lookup | job build, test | store publish
carry one package
where one repo of 40 packages · the main branch
@step Resolve: Every package is listed; drafts and private ones are dropped.
foot: only ready, public packages go on
at resolve
grid 2
  job: ui-kit | 3.2.0 · ready [+ kept]
  job: router | 1.9.4 · ready [+ kept]
  job: icons | 0.8.0 · draft [- draft: skip]
  job: internal-tools | 0.1.0 · private [- private: skip]
@step Cache: Each package's hash picks its cache shard.
at lookup
rows
  ui-kit ; 3.2.0 | hash = 0x51a2 ; * shard 2 of 8 | => cache: cache shard 2 | a hit ; built before
  router ; 1.9.4 | hash = 0x9f07 ; * shard 7 of 8 | => cache: cache shard 7 | ! a miss ; build it
  ! a miss sends the package on to build
@step Publish: The built package is renamed for the registry.
at publish
map rename
  job: router 1.9.4
  built from the main branch
  to
  + name; + version; + licence; - source maps; - test files
```
