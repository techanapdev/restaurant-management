# @rm/platform

Shared platform layer, reusable by other verticals (restaurant now, salon later).
Nothing in here may import from `@rm/restaurant`.

| Module | Owns | Status |
|---|---|---|
| `rbac` | permission/role catalogue, access checks, dashboard routing | built (DB: migrations 0001-0002) |
| `tenancy` | tenant/branch types, brand theme tokens with branch inheritance | built |
| `billing` | plans, branch quota, subscriptions, partner commission | types + quota; payments later |
| `booking` | reservations and walk-in queue | interface only |
| `line` | LINE OA per tenant, LIFF, push-quota tiers | interface + quota policy |
| `notifications` | channel-agnostic notify (LINE, email, in-app) | interface only |
| `membership` | brand-level loyalty points | interface + earn rule |

The database is the source of truth for authorization (RLS). The TypeScript
checks here are for UI decisions (which buttons/dashboards to show), never
for security.
