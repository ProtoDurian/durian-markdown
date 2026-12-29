---
title: Words that stay
description: One line of a box lights up or changes; the other lines do not move and do not fade.
format: 12
---

## A lit line

```animation
title: Bread
role f c4: things to weigh
f bowl: Bowl | 500 g flour | 10 g salt | 350 g water
f oven: Oven | 230 degrees
bowl -> oven
@start Everything stands on the table.
@step Flour first.
light bowl.1
@step Then the salt.
light bowl.2
@step The oven is warm.
light oven
@step The water at the end, a little more of it.
text bowl: 500 g flour | 10 g salt | 370 g water
light bowl.3
```

## A close look at a lit line

```animation
title: Two files, one result
role a c1: files
a ours: Ours | timeout: 30 | retries: 5 | region: north
a base: Base | timeout: 30 | retries: 3 | region: north
a theirs: Theirs | timeout: 60 | retries: 3 | region: north
ours -> base
base -> theirs
@start Three copies of one file.
@step Ours changed the retries.
camera ours base close
light ours.2
@step Theirs changed the time.
camera base theirs close
light theirs.1
@step Both changes stay.
camera all
text base: timeout: 60 | retries: 5 | region: north
```

## A thing that says the same again

```animation
title: A wallet
role m c2: money
m free: Free
m held: Held
m out: Paid out
free -> held
free -> out
held -> out
@start Fifty in the wallet.
say free: 50
say held: 0
@step Twenty are held.
free -> held: 20
say free: 30
say held: 20
@step A fee of three is paid at once.
free -> out: 3
say free: 27
say held: 20
@step The held twenty are paid.
held -> out: 20
say free: 27
say held: 0
```

## A value inside a line

```animation
title: One hour of rain
role h c5: houses
h house: Your house | flow 35 litres | log: info
h street: Street | flow 5
house -> street
@start It rains a little.
@step More rain.
text house: flow 60 litres | log: info
light house.1
@step A longer number, and a new level.
text house: flow 1200 litres | log: debug
light house.2
@step The street takes it all.
text house: flow 0 litres | log: debug
text street: flow 1205
```

## A name over more and fewer lines

```animation
title: From a held seat to a ticket
role record c1: a record
role act c4: a worker
role rail c6: the railway
## Orders
record booking: Your booking | Pending | money reserved
## Shop
act buyer: buyer | no ticket yet
## Railway
rail seat: the seat | held | no passenger
@start The seat is held.
@step The buyer pays.
buyer -> booking: I will pay
text booking: Buying | money reserved
light booking.1
@step The booking is done.
buyer -> booking: ticket
text booking: Completed | money taken
light booking.1,booking.2
@step The page is closed.
text booking: Closed
```
