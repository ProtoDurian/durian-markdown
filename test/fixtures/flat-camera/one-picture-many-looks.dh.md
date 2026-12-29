---
title: "One picture, many looks"
description: One drawing for a whole story, with a camera that goes close to the part a step talks about.
format: 12
---

## One picture, many looks

The drawing is written once. Each step goes close to the boxes it talks about; the rest stays in view, pale.

```animation
title: Booking a room
role p c2: people
role s c1: services
role d c4: data
## People
p ana [person]: Ana
p desk: Front desk
## Services
s web: Website | takes the booking
s pay: Payment | charges the card
s mail: Mail | sends the letter
## Data
d rooms [cylinder]: Rooms | 40 rooms | 12 free
d bills [cylinder]: Bills
ana -> web
web -> rooms
web -> pay
pay -> bills
web -> mail
mail -> desk
@start Ana wants a room, and five parts work together.
@step Ask: Ana asks the website for a room.
camera ana web close
ana -> web: a room, 2 nights
@step Look: The website looks up the free rooms. There are twelve.
camera web rooms close
web -> rooms: any free?
light rooms.2
@step Pay: The payment part charges the card and writes a bill.
camera pay bills close
pay -> bills: 180
@step Book: One room less is free.
camera rooms close
text rooms: 40 rooms | 11 free
light rooms.2
@step Done: The front desk has the letter before Ana arrives.
camera all
mail -> desk: Ana, 2 nights
```

The same words in a small drawing, where nothing needs to come closer:

```animation
title: Two editions of a book
role t c4: plates
role b c1: books
align: top
## 1st edition
t t1: plates | 2019
b p1: printed book | 40 pages | red cover
## 2nd edition
t t2: plates | 2024
b p2: printed book | 48 pages | red cover
@step New: The printer adds a chapter and makes new plates.
camera t1 t2 far
t1 -> t2: new chapter
@step Print: Each edition is printed from its own plates.
clear
camera all
t1 -> p1: prints
t2 -> p2: prints
@step Pages: The second book is longer.
clear
camera p1 p2 far
light p1.1,p2.1
```
