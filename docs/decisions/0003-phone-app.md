# 0003: Phone app

- **One app for both roles.** The person's role chooses the screens. It uses the same API, request formats and translations as the website.
- **A weight is saved on the phone first, then sent.** The queue is in SQLite, so it survives a restart. An item leaves the phone only when the server has it. If the server refuses it, it stays on the screen until the person has read why.
- **The phone sends how old a weight is, not the time.** Clocks on phones can be wrong. The server uses the age to choose the day. It accepts today and yesterday, the same days the factory can weigh.
- **A trip can start and finish only with signal.** Starting tells the suppliers, and finishing checks that no stop is left. Everything between them works without signal.
- **Android tracks the trip with a visible service.** The person sees a notice while it runs, and the app never asks for location "all the time". Tracking stops when the trip ends.
- **Suppliers open the collector's position in Google Maps.** A map inside the app needs a Google Maps key. The app shows the distance itself.
- **React has one version in the whole repository.** React Native needs an exact version, so the website uses the same one. Expo decides when it moves.

Not built yet: alerts when the app is closed, which need a Firebase project. Not tested yet: a real phone. See the checks below.

## Check on a real phone before release

1. Start a trip, lock the phone for 10 minutes and drive. The position must keep moving on the "On the road" page.
2. Turn on flight mode, enter two weights, restart the phone, and turn flight mode off. Both weights must arrive once.
3. Do the first check on a phone with strong battery saving, such as Xiaomi, Oppo or Vivo. These may stop the app, and then need a battery setting.
