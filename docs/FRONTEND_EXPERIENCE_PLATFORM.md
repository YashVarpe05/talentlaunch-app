# TalentLaunch Frontend Experience Platform

## Purpose

The experience platform is the shared interaction layer used by the App Shell and feature routes.
It extends the waitlist identity through TalentLaunch-owned components; feature modules do not
select a third-party visual language. The platform remains intentionally small and is expanded only
after the same interaction is proven in at least two routes.

## Architecture

```text
feature route
  -> TalentLaunch UI component (`src/components/ui`)
    -> native HTML, CSS, React, or one approved implementation dependency
      -> semantic tokens in `src/app/globals.css`
```

The current shared layer owns:

- Button variants, pending state, and disabled semantics.
- Dialog focus trapping, focus restoration, scroll locking, body-level portals, and confirmation.
- Toast status announcements, bounded stacking, dismissal, and timer pause while reading.
- Form controls and an associated label/help/error field composition.
- Alerts, progress, skeletons, empty states, and processing states.
- Page, card, and table composition.
- App Shell command search, navigation, notifications, AI entry, workspace switching, responsive
  drawers, keyboard shortcuts, and route transitions.

Route-specific evidence, score, diff, timeline, editor, and table behavior stays in its domain until
two routes share the same data and interaction contract. Visual resemblance alone is not enough to
justify a shared abstraction.

## Dependency Decision Matrix

| Ecosystem | Decision | Current overlap | Adoption trigger |
| --- | --- | --- | --- |
| shadcn/ui | Reject as a second design system | TalentLaunch already owns styled primitives | Copy an isolated implementation idea only after review; do not install its default theme |
| Radix UI | Defer, selective only | Dialog and drawer semantics are implemented and tested | Add one primitive when a complex menu, popover, or combobox cannot be made reliably with native HTML |
| Motion | Defer | Product motion is covered by CSS transforms, opacity, and reduced-motion rules | A measured shared-layout, gesture, or interruptible animation that CSS cannot express |
| Magic UI / Aceternity / Skiper / ReUI | Reject for authenticated product UI | Conflicts with the binding TalentLaunch brand and component vocabulary | None; patterns may be studied, not imported as a kit |
| cmdk | Defer | Shell command search already supports filtering, arrows, Enter, Escape, and focus management | Entity search, grouped commands, and async results make the current implementation materially hard to maintain |
| dnd-kit | Defer to the route that needs it | Builder currently has deterministic keyboard-safe movement controls | Direct manipulation is approved for a specific editor and includes keyboard/screen-reader announcements |
| Lucide | Keep | It is the established icon contract across the product | Continue using one icon style; no second icon package |
| Sonner | Reject for now | The shared Toast provider is small, branded, and accessible | Replace only if measured requirements exceed the local implementation |
| React Hook Form | Defer | Native constraints and local form state cover current forms | A complex client form demonstrates validation or rerender problems that the library measurably solves |
| TanStack Table | Defer to Admin/Recruiter table work | Existing tables are server-paginated or bounded | Multi-column sort/filter/selection becomes a real product requirement |
| TanStack Virtual | Reject until measured | No current route renders an unbounded client-side row set | Profiling shows long-list DOM cost after server pagination is exhausted |
| Floating UI | Defer | Current overlays are centered dialogs or structurally positioned panels | Collision-aware anchored popovers or tooltips are approved |
| LottieFiles | Reject without an asset | CSS communicates current processing and completion states | One licensed, self-hosted, size-bounded asset has a static reduced-motion fallback |
| React Aria | Defer | Native controls and existing focus contracts cover current primitives | A new complex widget needs its interaction model and does not overlap Radix |

Official implementation references: [Radix accessibility](https://www.radix-ui.com/primitives/docs/overview/accessibility),
[Motion for React](https://motion.dev/docs/react), [dnd-kit accessibility](https://docs.dndkit.com/guides/accessibility),
[React Hook Form](https://www.react-hook-form.com/), [TanStack Table](https://tanstack.com/table/v8), and
[Floating UI](https://floating-ui.com/docs/usefloating).

## Motion And Performance

- Standard state changes use CSS and the motion tokens in `docs/FRONTEND_DESIGN_ROADMAP.md`.
- Dialogs portal to `document.body`, preventing route transitions or overflow containers from
  changing their viewport geometry.
- Route transitions release their transform after entry so fixed descendants do not inherit a
  permanent transformed containing block.
- Reduced motion disables movement and repeated progress animation.
- Server Components remain the default. Shared client providers are limited to shell interaction,
  toasts, and route-owned workflows.
- Heavy editors, PDF renderers, and charts remain route-scoped or dynamically loaded.

## Accessibility Contract

- Dialogs trap focus, close with Escape, restore focus, lock background scrolling, and expose an
  accessible name and optional description.
- Confirmation cannot dismiss while its action is pending.
- Pending buttons set `aria-busy` and become non-interactive.
- Toast timers pause while pointer or keyboard focus is inside the toast; failures use alert
  semantics and other notices use status semantics.
- Form fields associate labels by nesting the native control and provide help/error slots.
- Empty and processing states always include a plain-language title and recovery or progress text.
- Every animation has a reduced-motion fallback and every icon-only command has an accessible name.

## Route Usage

- App Shell uses shared Dialog, EmptyState, Toast, Button, and Form primitives.
- Resume Checker and Builder use the shared ProcessingState.
- Builder and Applications use the shared ConfirmationDialog.
- Admin server-action confirmation uses the shared confirmation experience and native
  `requestSubmit()` instead of `window.confirm()`.
- Applications, Admin project upload, and Enterprise forms reuse FormField.
- Resume Intelligence and shell overlays reuse EmptyState.

No feature behavior, API, domain schema, or product route is changed by this layer.
