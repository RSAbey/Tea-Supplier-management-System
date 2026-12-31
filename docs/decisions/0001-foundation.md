# 0001: Foundation

Follows the build specification of 1 January 2027 (NestJS, MongoDB, React, one repository). This records where the code differs from it, and why.

| Topic | Specification | Here | Reason |
|---|---|---|---|
| Sign-in tokens | 15-minute access token plus a rotating refresh token | One random session token, stored hashed and checked on every request | Resets and deactivations work at once. Rotation can sign people out when a reply is lost, which is common on weak mobile signal. Costs two small indexed reads per request. |
| Vehicle and route | Separate collections | Inside the collector | Today each collector has one vehicle and one route. Split them when trips are built, if vehicles are shared. |
| Maps | Google Maps | OpenStreetMap through Leaflet | Needs no key or billing account. The map is one component, so it can change. OpenStreetMap's public tiles are for light use only: choose a provider with `VITE_MAP_TILES` before launch. |
| Lint | ESLint and Prettier | oxlint | typescript-eslint does not support TypeScript 7 yet. |

## Rules worth knowing

- Suppliers and collectors cannot see each other's weight until the factory confirms. Otherwise they could copy it, and the comparison would prove nothing.
- Staff can accept the proposed weight or choose one of the readings with a reason. They cannot type a fourth figure. They weigh again instead.
- A NIC works once as a temporary password for 7 days. Only staff can reset a password, because anyone may know a NIC.
- Money entries are never changed. A correction adds a reversal and a new entry.
- Leaf confirmed without an approved price waits, and is paid when a price is approved.
