# Tea supplier management system

Connects tea suppliers, tea collectors and factories: registration, leaf weights checked by all three sides, approved prices, and what each supplier is owed. The first client is Andaradeniya Estate.

| Folder | Contents |
|---|---|
| `apps/api` | NestJS API and MongoDB |
| `apps/web` | React dashboard for staff and admins, and simple pages for suppliers and collectors |
| `apps/mobile` | Expo (React Native) app for suppliers and collectors |
| `packages/shared` | Weight, price and NIC rules, request formats, and translations |
| `brands` | One folder of names, colours and contacts for each client |
| `e2e` | Browser tests of the main flow |

- [Set up and run it](docs/setup.md)
- [Decisions and their reasons](docs/decisions/0001-foundation.md)

## Status

Working: sign-in and roles, factories, staff, supplier and collector registration, collector suggestions, three-way weight check, approved prices, supplier balances, corrections, pickup requests, collector trips with a load checklist, live position, problem reports and in-app messages. The phone app does the same for suppliers and collectors, keeps weights when there is no signal, and sends the collector's position while the phone is locked.

Not built yet: alerts on a locked phone, advances, shop, PDF and Excel reports, and income and expenses.
