# Release renderer history with fixed host slots

This lane uses each release's actual `DocumentView`, one fixed synthetic
`div/pre/code` host slot, and one fixed 0.13.0 stylesheet. The made-up ordinary
text fixture is the one used in the real chat benchmark. It has prose, tables,
code, lists and headings; no tabs or rich parts. The private host's code and
stylesheet are not included, so this does not reproduce its transcript window.

Ten sequential interleaved rounds visit 0.6.2 through 0.13.0, including the 0.8.1
midpoint and a byte-identical 0.13.0 control. Alternate rounds reverse order.
Drawing includes a forced layout per reply. Parse is reported separately.
The phone drawing profile uses CPU throttling6; desktop uses1. Script loading
and parsing the fixture happen outside the drawing totals. One browser and one
page at a time run on a standard free GitHub runner.

Watcher probes run separately from all timing samples. They count calls to
`document.getAnimations()`, returned animations, calls to `querySelectorAll`
with exactly the selector `figure`, and registered 2000ms intervals. Each probe
mounts120replies, scrolls12times and waits2300ms. The ordinary fixture has no
figures; an original mixed-tabs fixture is the positive control.

Source history establishes that `usePauseAway` arrived in commit `e9486cf`,
first released in0.8.0. It initially installed a watcher/timer per document.
Commit `c53ffc1`, first released in0.12.0, shares one watcher per page. Both
implementations call `getAnimations()` only for figure observer callbacks or a
timer sweep when figures are away. Source chronology alone is not a causal
performance result.

The current local count-first probe finds zero figures and zero getAnimations
calls in the actual fixture at1280/390 after mounting, scrolling and waiting.
The180-figure control produces80/76calls, so the counter is live. The ordinary
fixture's241figure queries take about0.5/0.4ms total. This drops getAnimations
as an explanation of that fixture's regression; it does not claim all animation
pages are cheap or that the real host performs identically to this microbench.

The workflow prepares detached release worktrees and runs only by explicit
dispatch or deliberate push to `measure/chat-renderer-history`. It adds no
ordinary CI job. Raw timing rows, exact hashes and separate instrumented probes
are preserved. No renderer, watcher, accessibility or print behaviour changes.
