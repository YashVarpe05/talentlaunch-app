# TalentLaunch Application Shell

## Architecture

`AppShell` is the authenticated workspace frame for candidate and recruiter routes. Route layouts provide navigation, workspace identity, plan state, AI runtime state, and initial notifications. Feature pages provide only page content.

```text
dashboard/recruiter layout (server)
  -> Clerk-backed AppUser + plan
  -> AI runtime status
  -> user_notifications (Supabase service role)
  -> AppShell (client interaction boundary)
       -> SidebarNav
       -> DashboardTopbar
       -> command/search dialogs
       -> notification center
       -> AI workspace entry
       -> route content
       -> toast/floating layers
```

The shell does not introduce another auth, permission, AI, or API system. Notification mutations use the canonical API envelope at `/api/v1/notifications`; all database access remains server-only.

## Navigation Contract

Routes are declared as `NavItem[]` in the owning server layout. A navigation item defines its URL, label, Lucide icon key, section, optional search keywords, and optional children. The same model powers desktop navigation, the mobile drawer, breadcrumbs, recent pages, and command search.

- Active state uses `aria-current="page"` and the longest matching route.
- Recent pages are stored locally and never treated as account data.
- Nested and explicitly pinned items are supported by the route model without changing feature pages.
- Candidate and recruiter workspaces use the same shell with different route data.
- Workspace switching appears only when more than one real option is available.

## Responsive Behavior

| Width | Shell behavior |
| --- | --- |
| Mobile | Sidebar becomes a focus-trapped drawer. Top-bar actions use icon controls. A single floating AI action remains reachable above the safe area. |
| Tablet/laptop | Sidebar uses a compact icon rail to preserve content width. Labels remain available through accessible names and tooltips. |
| Desktop | Sidebar expands to the full grouped navigation and can be collapsed persistently. |
| Ultra-wide | Content remains owned by feature pages; the shell does not stretch or recenter page-specific layouts. |

The shell uses structural breakpoints rather than fluid type. Route content enters with a short CSS transition; reduced-motion users receive an immediate crossfade-free update.

## Accessibility

- The root skip link targets the shell's `main-content` landmark.
- The mobile drawer and all shell dialogs trap focus, close with Escape, restore trigger focus, and lock background scrolling.
- Icon-only controls have accessible names and familiar visual symbols.
- Current navigation, unread notification counts, AI runtime state, errors, and toast messages have text or ARIA equivalents.
- Command results support arrow-key selection and Enter activation.
- Focus styles use the brand token and meet the shared design-system contract.
- Motion is disabled where movement is not essential when `prefers-reduced-motion` is enabled.

## Theme And Brand

The waitlist identity remains binding. The shell uses the official near-black/navy foundation, TalentLaunch blue, and cyan only for AI state. Inter is the product UI family, Poppins is reserved for the wordmark, and JetBrains Mono is used for compact technical labels.

The theme boundary is `data-theme="talentlaunch-dark"`. It is intentionally dark-only until a complete WCAG-tested light palette exists; adding a partial light toggle would create inconsistent feature pages.

## Loading And Recovery

- `dashboard/loading.tsx` provides a route-neutral workspace skeleton while the persistent shell stays interactive.
- Candidate and recruiter route errors use one Sentry-backed recovery component.
- Toasts provide non-blocking mutation feedback.
- Notification updates are optimistic and roll back if the canonical API request fails.

## Remaining Layout Components

No additional shell component is required for current routes. Future work can extend the existing contracts when product behavior exists:

- Add server-backed cross-entity search providers to the command surface.
- Add organization workspaces to `workspaceOptions` when organization access ships.
- Add account-synced favorites only when users need them across devices.
- Add a fully tested light theme as one complete palette, not route by route.
