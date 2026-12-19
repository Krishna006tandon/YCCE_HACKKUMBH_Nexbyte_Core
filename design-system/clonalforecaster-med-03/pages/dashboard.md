# Dashboard page override: research analysis workspace

The UI/UX Pro Max search selected a data-dense dashboard style and a generic
Enterprise Gateway pattern. Keep the dashboard density/accessibility guidance;
reject the gateway's marketing hero, sales CTAs, logo carousel, and treatment
context because this application is a local research workbench.

## Composition

- Replace the left-sidebar + stacked overview with a compact navy utility bar
  and a horizontally scrollable workflow navigation: Overview, Input,
  Signatures, Pathways, Clones, Scenario, Evidence, Evaluation, and Report.
- Keep the page on a restrained white/slate canvas with a clear 12-column
  analysis grid. No hero illustration, gradients, or decorative badges.
- The overview begins with the active run's actual status, sample ID, input
  SHA-256, elapsed time, and measured module counts. When no response exists,
  show an explicit empty state and a clear route to Input.
- Make the SBS96 chart and fitted weights, API-backed Reactome gene-pathway
  graph, candidate clone tree, and scenario fishplot prominent. Never prefill
  these views with fixture results.
- Keep file upload, settings, and local input inspection in the Input view.
  Keep the evaluation view clearly separated from per-run results.

## Palette and type

| Role | Token | Value |
|---|---|---|
| Deep navigation | `--navy-950` | `#102235` |
| Navigation surface | `--navy-900` | `#172D43` |
| Main canvas | `--surface` | `#F4F7FA` |
| Result cards | `--surface-raised` | `#FFFFFF` |
| Main text | `--ink` | `#172B3D` |
| Secondary text | `--slate-600` | `#53697B` |
| Borders | `--slate-200` | `#D8E1E8` |
| Primary data/action | `--teal-700` | `#087C72` |
| Primary hover | `--teal-800` | `#06655E` |
| Partial/warning | `--amber-800` | `#80520C` |
| Error | `--red-700` | `#B42332` |

Use the system sans-serif stack for prose and a local monospace stack for
coordinates, hashes, sample IDs, and numeric output. Do not fetch Google Fonts
or other remote assets. Use teal together with labels/shapes; color is never the
only status or chart encoding.

## Components and states

- Use compact 8–16px card spacing, 20–28px section separation, visible keyboard
  focus, persistent labels, and 44px minimum touch targets.
- `computed`, `partial`, `unavailable`, `running`, and `error` each need a
  visible text label and distinct styling. Empty states explain the next action;
  errors use `role="alert"`; loading retains context and disables duplicate runs.
- The pathway visualization may draw only `pathways.items` and `pathways.edges`
  from the active API response. Do not infer links from signatures to therapies
  or add hardcoded pathway/gene membership.
- Clone ancestry remains a hypothesis. Show measured prevalence type and
  uncertainty; label scenario curves as normalized hypothetical relative
  fractions with user-defined assumptions.
- Evidence displays retain exact matching, source/version, evidence level,
  provenance URL, and limitations. Safely render all uploaded/external strings.
- The Report view is built from the current engine response only. Render it
  through React text nodes, print with print-specific CSS, and export JSON/CSV
  without HTML interpolation or unsupported recommendation fields.
- The demo guide lists the verified M06 fixture filenames and settings only;
  every run must be recomputed by the engine.

## Responsive behavior

- At 1440px, preserve broad chart areas and the two-column result layout.
- At 1024px, collapse side-by-side scientific panels before reducing chart
  labels or hiding provenance.
- At 768px and 375px, workflow navigation scrolls within its own row, charts
  and tables fit the viewport, and no page-level horizontal scroll is allowed.
- Respect `prefers-reduced-motion`; use short opacity/color transitions only.
