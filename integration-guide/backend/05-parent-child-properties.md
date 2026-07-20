# 05 · Parent / Child Properties

> **Status: proposal / not yet wired in.** This describes a feature the other docs
> do **not** yet account for. Nothing in [01-data-model.md](01-data-model.md),
> [03-minimal-db-schema.md](03-minimal-db-schema.md), or the workflows assumes it.
> Read this before deciding to adopt it.

## The problem

Some units contain other units. Examples:
- An **entire floor** in a building is rentable as one unit **and** each **room** on
  that floor is separately rentable.
- A **whole villa** vs. its individual **bedrooms**.
- A **duplex** rented whole, or as **upstairs / downstairs** apartments.

These share physical space, so they **can't be sold at the same time**: if the whole
floor is booked, every room on it must go unavailable, and vice-versa. This is an
**overlapping-inventory** relationship, not just a folder/grouping.

## Two things people conflate

1. **Grouping (cosmetic)** — "these units belong to the same building/owner." No
   availability impact. Channex already has **groups** (`/groups`) and you may have
   an `owner`/`building` foreign key. *Not* what this doc is about.
2. **Parent/child overlapping inventory (functional)** — booking the parent consumes
   the children and vice-versa. This needs real modeling. **This** is the topic.

## Data model options

### Option A — self-referencing `house` + a relationship table (recommended)
Keep one `house` table; add a nullable parent pointer *and* an explicit
**components** table describing what overlaps what.

```sql
ALTER TABLE house ADD COLUMN parent_house_id uuid REFERENCES house(id);  -- null = top-level
ALTER TABLE house ADD COLUMN rentable       boolean DEFAULT true;         -- some parents are container-only

-- which children make up a parent (a floor = rooms 1..4)
CREATE TABLE house_component (
  parent_house_id uuid REFERENCES house(id),
  child_house_id  uuid REFERENCES house(id),
  PRIMARY KEY (parent_house_id, child_house_id)
);
```

- Each rentable node (parent *and* each child) is still a normal `house` row → it maps
  to Channex the usual way (its own `channex_property_id`/`room_type_id`, rate plans,
  calendars). No change to the Channex mapping model.
- `house_component` is the overlap graph you use to cascade availability (below).

### Option B — parent as a Channex "property", children as "room types"
Channex's native tree is Property → Room Type. You *could* map a building/floor to a
Channex **property** and each child unit to a **room type** under it. Tempting, but:
- It **breaks the houses-only simplification** (one house = one property = one room
  type) that the rest of the guide relies on.
- Channex room types under one property do **not** auto-block each other; you'd still
  have to compute overlap yourself.
- Whole-unit-vs-sub-unit overlap (floor vs room) isn't what Channex's room-type model
  means (parallel room types are independent inventory).

→ Prefer **Option A**. Keep every rentable node a first-class `house`; model overlap
in *your* DB; drive Channex the same way per node.

## The hard part: availability cascade

Parent/child is easy to store and hard to keep consistent. The rule:

> Booking (or blocking) **any** node must make every **overlapping** node
> unavailable for those dates — parent→children **and** child→parent.

On any availability change for a node, recompute and **push** the affected dates for:
- all its `child_house_id`s (if a parent got booked), and
- its `parent_house_id` (if a child got booked) — and that parent's *other* children
  if the parent becoming unavailable should cascade (usually yes).

Each affected node's `availability_calendar` is updated locally **and pushed to
Channex** (`POST /availability`) so its OTAs reflect it. This is the same
"you are the source of truth" invariant as [04-workflows.md](04-workflows.md), just
fanned out across the overlap graph.

### Booking flow delta (vs. [04-workflows.md](04-workflows.md) case B)
Add one step after any booking (B1 direct or B2 from OTA):
1. …create booking, set the booked node's availability → 0 …
2. **NEW:** look up overlaps via `house_component` (both directions) → set each
   overlapping node's `availability_calendar` → 0 for the stay dates → **push each**.
3. On cancellation, reverse: restore availability on the node *and* re-open overlaps
   **only if** no other overlapping booking still blocks those dates.

> The cancellation case is the tricky one: a child re-opens only if the parent (and
> siblings sharing the space) are also free for those dates. Recompute from all
> active bookings on the overlap set, don't just flip back to 1.

## What to decide before adopting
- **Depth:** only one level (floor → rooms), or arbitrary nesting (building → floor →
  room)? `house_component` supports arbitrary depth; the cascade must walk transitively.
- **Container-only parents:** is the building itself ever rentable, or just a group?
  If never rentable, set `rentable = false` and don't create Channex entities for it.
- **Pricing:** parent price vs. sum of children — independent (set both manually) or
  derived? Start independent; derived pricing is a later revenue feature.
- **Partial overlap:** rooms that belong to two parents (rare) — `house_component`
  handles it, but the cascade cost grows.

## If/when adopted, files to update
(Not done yet, per request.) `01-data-model.md` (+`parent_house_id`, `house_component`),
`03-minimal-db-schema.md` (DDL), `04-workflows.md` (cascade step), and
[../channex/06-sync-ari.md](../channex/06-sync-ari.md) (multi-node push).

## Related
→ [01-data-model.md](01-data-model.md) · [04-workflows.md](04-workflows.md)
