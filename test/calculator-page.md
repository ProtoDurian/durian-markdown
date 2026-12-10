# Calculators

```chart
layout: calculator
title: What will storage cost this month?
controls:
  - slider: stored
    label: Data stored
    unit: GB
    min: 100
    max: 5000
    step: 100
    value: 1200
  - slider: price
    label: Price per GB
    unit: USD per GB
    min: 0.01
    max: 0.1
    step: 0.001
    value: 0.023
  - slider: requests
    label: Requests
    unit: million
    min: 0
    max: 400
    step: 10
    value: 120
  - select: tier
    label: Storage class
    options: [Standard, Archive]
    value: Standard
  - toggle: replicated
    label: Keep a second copy
    value: false
  - button: Small archive
    set: { stored: 200, requests: 20, tier: Archive }
  - button: Busy site
    set: { stored: 4000, requests: 300, tier: Standard }
let:
  discount: "tier == 'Archive' ? 0.4 : 1"
  storage: "stored * price * discount * (replicated ? 2 : 1)"
  fees: requests * 0.4
  total: storage + fees
calc:
  - let: discount
    label: Class factor
  - let: storage
    label: Storage
    format: money
  - let: fees
    label: Request fees
    format: money
  - let: total
    label: Monthly bill
    format: money
    result: true
```

```chart
layout: calculator
title: How long until the tank is full?
controls:
  - slider: rate
    label: Inflow
    unit: litres per hour
    min: 10
    max: 200
    step: 5
    value: 60
  - slider: size
    label: Tank size
    unit: litres
    min: 100
    max: 2000
    step: 50
    value: 800
let:
  hours: size / rate
  days: hours / 24
calc:
  - let: hours
    label: Time to fill
    unit: hours
    note: tank size ÷ inflow
  - let: days
    label: In days
    unit: days
    result: true
kind: line
x: { label: hours from now, values: [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48] }
y: { label: litres }
series:
  - name: Water in the tank
    data: "[0, min(rate * 3, size), min(rate * 6, size), min(rate * 9, size), min(rate * 12, size), min(rate * 15, size), min(rate * 18, size), min(rate * 21, size), min(rate * 24, size), min(rate * 27, size), min(rate * 30, size), min(rate * 33, size), min(rate * 36, size), min(rate * 39, size), min(rate * 42, size), min(rate * 45, size), min(rate * 48, size)]"
  - name: Tank size
    line: dashed
    data: "[size, size, size, size, size, size, size, size, size, size, size, size, size, size, size, size, size]"
```

```chart
layout: calculator
title: Will the seed packets last?
inputs: label
formulas: worked
controls:
  - slider: beds
    label: Garden beds
    min: 1
    max: 20
    value: 8
  - slider: per_bed
    label: Seeds per bed (sown by hand)
    unit: seeds
    min: 10
    max: 80
    step: 5
    value: 40
  - slider: packets
    label: Packets bought
    min: 1
    max: 12
    value: 4
  - slider: per_packet
    label: Seeds per packet
    unit: seeds
    min: 50
    max: 200
    step: 10
    value: 100
  - button: Small garden
    set: { beds: 3, packets: 2 }
  - button: Market garden
    set: { beds: 18, packets: 6 }
let:
  need: beds * per_bed
  have: packets * per_packet
  spare: have - need
  enough: "spare >= 0 ? 'Enough seed' : 'Short of seed'"
  look: "spare >= 0 ? 'good' : 'bad'"
  tiles: "[min(need, have) / 20, max(spare, 0) / 20, max(-spare, 0) / 20]"
calc:
  - let: need
    label: Seeds needed
    unit: seeds
  - let: have
    label: Seeds in the packets
    unit: seeds
  - let: spare
    label: Seeds left over
    unit: seeds
    result: true
  - let: enough
    label: Verdict
    verdict: true
    tone_from: look
  - let: tiles
    label: Each tile is 20 seeds
    units: { planted: c3, spare: good, missing: bad }
    slots: 120
    per_row: 30
```

```chart
layout: calculator
title: How full are the trays?
controls:
  - slider: filled
    label: Trays filled
    min: 0
    max: 64
    value: 40
let:
  open: 64 - filled
  tiles: "[filled, open]"
calc:
  - let: open
    label: Trays still open
    unit: trays
    result: true
  - let: tiles
    label: Each tile is one tray
    units: { filled: good, open: muted }
    slots: 64
    per_row: 32
```

