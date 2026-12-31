# Setup

You need Node.js 22 or later, and Docker for the local database.

```bash
npm install
cp .env.example .env            # Windows: copy .env.example .env
docker compose up -d --wait     # local MongoDB
npm run seed -w @tea/api        # sample people and today's leaf
npm run dev:api                 # terminal 1
npm run dev:web                 # terminal 2, then open http://localhost:5173
```

The seed prints the sample sign-ins. Everyone in it is invented. It refuses to run in production, or on a database that already has people in it.

## Checks

```bash
npm run lint
npm run typecheck
npm test         # needs the local database; uses its own temporary databases
npm run e2e      # needs the API, the website, the phone app in a browser, and fresh sample data
```

## Phone app

The app sends the collector's position while the phone is locked. Expo Go cannot do that, so build the app itself. You need Android Studio, or Xcode on a Mac.

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=http://<this computer's IP address>:3000 npx expo run:android
```

A release build needs an `https` address, because phones refuse plain `http` there. To get an installable Android file without Android Studio, run the **Android app** workflow on GitHub with the address of the API, and download the result from the run.

That file is signed with a test key. Google Play needs its own key, and `appId` in `brand.json` cannot change after the first upload there.

To test the screens in a browser:

```bash
EXPO_PUBLIC_API_URL= npm run export:web -w @tea/mobile
npx -w @tea/mobile expo serve dist --port 8081      # then npm run e2e
```

## Using MongoDB Atlas

1. Put the connection string in `.env` as `MONGODB_URI`. Never commit it, and never paste it into a chat.
2. Set `MONGODB_DB` to a name that no other project on the cluster uses.
3. Run `npm run db:setup -w @tea/api` to create collections, validators and indexes. Run it again after each release.
4. Create the first admin. The mobile number is the sign-in name and the NIC is the first password:

```bash
ADMIN_NAME="..." ADMIN_NIC="..." ADMIN_MOBILE="..." npm run create-admin -w @tea/api
```

## Hosting

The website and API must share one address, with `/api/*` sent to the API. The session cookie depends on it. Set `NODE_ENV=production` for the API.

## Another client

Copy `brands/andaradeniya` to a new folder, change `brand.json` and the three icons, and build with `BRAND=<folder>`. Give each client a separate database.
