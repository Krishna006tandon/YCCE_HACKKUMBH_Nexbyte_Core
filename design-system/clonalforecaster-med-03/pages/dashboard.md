# Dashboard Page Overrides

> **Project:** ClonalForecaster MED-03
> **Page type:** Existing computational-oncology research workbench

These rules override the generated Master where it suggests a marketing site. The
skill's product search matched an analytics dashboard and its data-dense style;
the generated Enterprise Gateway pattern, sales CTA, hero video, and client-logo
sections do not apply to this application and must not be added.

## Layout

- Preserve the current application shell and research-module navigation.
- Use a compact, persistent sidebar on desktop and a horizontally scrollable
  navigation row on narrow screens. Keep the work area fluid with a readable
  maximum width around 1600px.
- Keep upload, provenance, analysis status, and results in distinct regions.
  Keep genome build and territory visible; progressively disclose optional
  purity, disease context, and variant-level copy-number inputs.
- Do not add a marketing hero, sales/login calls to action, or decorative
  illustration.

## Tokens and typography

- Default to a light canvas (`#F8FAFC`), white result cards, navy/near-black
  text (`#0F172A`), muted text (`#475569`), and slate borders (`#CBD5E1`).
- Use institutional blue (`#1E40AF`) for primary actions and data series.
  Reserve amber for caveats and partial states; pair it with dark text. Use
  green only for computed/ready states and red for errors.
- Keep the generated Fira font pairing as a reference, but do not load remote
  fonts. Use the existing system sans-serif stack for interface text and a
  local monospace stack for genomic identifiers and numeric values.
- Use compact 8–16px spacing within data cards and clear 16–24px separation
  between analysis sections.

## Results, evidence, and status

- Preserve the existing SBS96 spectrum, fitted signature weights, Reactome
  pathway membership, clone-tree hypothesis, and user-assumption fishplot.
- Show observed values, units, labels, and provenance beside charts; never use
  color as the only encoding. Keep accessible text/table alternatives.
- Render `computed`, `partial`, `unavailable`, `running`, and `error` states
  distinctly. Keep limitations and stale-response protections visible.
- Evidence cards must retain exact variant/disease matching, source/version,
  evidence level, provenance link, and abstention language.
- Keep the M03 synthetic signature benchmark separate from the exploratory
  TCGA BRCA histology feature-table results. Display the measured negative
  combined-feature delta and unresolved matrix provenance; do not imply
  validated predictive lift or clinical utility.
- Clone ancestry remains a hypothesis. Scenario fractions are hypothetical
  and driven only by explicit user assumptions.

## Interaction and responsive behavior

- Keep keyboard focus visible, labels persistent, and errors announced.
- Respect `prefers-reduced-motion`; use only short state transitions and no
  scroll-reveal animation or added animation dependency.
- At laptop and smaller widths, collapse the upload/results grid before the
  sidebar navigation; avoid horizontal page scrolling at 375px, 768px,
  1024px, and 1440px.
