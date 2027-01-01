# 0002: Pickup requests and trips

- **A request and a trip start take turns.** Both change a counter on the collector in the same transaction, so MongoDB makes one wait. Without this, a request made while the trip starts could belong to no trip.
- **A supplier has one open request at a time.** It stays open until collected, missed or cancelled, even past midnight, so nobody is forgotten.
- **A request made after the trip starts joins it.** Its sacks count as not loaded, because the vehicle has already left.
- **Entering the weight marks the stop as collected.** The collector does one thing, not two.
- **Positions may arrive late or twice.** Points are unique by trip and time, and an old batch never moves the collector backwards. Phone clocks may be 5 minutes wrong. Points are deleted after 90 days.
- **A supplier sees the collector only while waiting for their own pickup.** Staff see every active trip.
- **The website sends a position only while the page is open.** The phone app also sends it while the phone is locked.
- **Messages store a type and a name, not a sentence.** Each person reads them in their own language.

Not built yet: checking advance money and shop goods in the load list. They join it when those features exist.
