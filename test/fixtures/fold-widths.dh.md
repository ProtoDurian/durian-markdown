# Fold widths

A calculator.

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

A state machine.

```state title="An order"
[start] -> cart
cart -> paying "check out"
paying -> paid "card accepted"
paying -> cart "card declined"
paid -> shipped "ship"
shipped -> [end]
state paying "Paying" note="waits up to 10 minutes for the bank"
group done "Fulfilment": paid, shipped
@step A shopper fills the cart.
at cart
@step They check out.
fire check out
@step The bank declines the card: back to the cart.
fire card declined
@step They try another card, and the bank takes it.
at paying
fire card accepted
```

An ER diagram.

```er title="Shop"
entity customer "Customer" [c1]
  id uuid pk
  email text unique
entity order "Order" [c2]
  id uuid pk
  customer_id uuid fk -> customer.id
  placed_at timestamptz
entity line "Order line" [c2]
  order_id uuid fk -> order.id
  product text
  quantity int
customer 1 -- 0..* order "places"
order 1 -- 1..* line "holds"
@step Start from the customer's key.
highlight customer.id
@step Each order keeps it in `customer_id`.
highlight order.customer_id
@step Each line of an order keeps the order's key in `order_id`.
highlight line.order_id
```

A dense table.

| Plot | Beds | Yield (kg) | Water (L) | Soil | Readiness |
| --- | ---: | ---: | ---: | --- | :---: |
| North, morning sun | 12 | 84 | 36 | Loam | Ready |
| South, afternoon sun | 8 | 62 | 44 | Clay | Review after rain |
| West, sheltered | 10 | 105 | 40 | Silt | Ready |
