# FieldIQ

An Android app for business development managers (BDMs) who visit mobile shops, and the server behind it.

- `app/`: React Native app (Expo SDK 58, Expo Router, TypeScript). BDM and manager screens.
- `server/`: Node.js API (Fastify, TypeScript) on PostgreSQL. It covers the 48 endpoints in the plan, the business rules, and the page a shop owner opens from WhatsApp.

Why this backend: the plan calls for PostgreSQL and one deployable server, and Node.js lets the app and the server share one language.

**All outlets, people, sales figures and scores in the sample data are made up.**

## Run it

You need Node.js 22 and, on the phone, Expo Go for SDK 58 or a development build.

```sh
cd server
npm install
npm start            # http://localhost:4000

cd app               # in a second terminal
npm install
npx expo start       # scan the code with the phone
```

The phone and computer must be on the same Wi-Fi. If the app does not find the server, open "Server address" on the sign-in screen and enter `http://<your computer's address>:4000`.

| Sign in as | Code | PIN or password |
|---|---|---|
| Arun K, Madurai | BDM01 | 1234 |
| Priya S, Trichy | BDM02 | 1234 |
| Karthik R, Coimbatore | BDM03 | 1234 |
| Manager | | manager-demo |

The sample shops are not near you. In the app, open **Me** and choose **Pretend I'm there**, or tap **Use the sample sticker** on the scan screen. Printable sample stickers are at `http://localhost:4000/demo/stickers`.

`npm run reset` in `server/` **deletes all visits and changes** and loads the sample data again.

## Server settings

No setup is needed to try it: without `DATABASE_URL` the server uses an embedded PostgreSQL kept in `server/data`.

| Variable | Use |
|---|---|
| `DATABASE_URL` | A PostgreSQL server to use instead |
| `DATA_DIR` | Where the embedded database is kept |
| `DEMO` | `off` turns off sample data and sample shortcuts |
| `MANAGER_PASSWORD` | Required when `DEMO=off` |
| `PUBLIC_URL` | Address put in owner links. Owners must be able to reach it |
| `PORT` | Default 4000 |
| `TRUST_PROXY` | Set to `true` when the server is behind a proxy |
| `ANTHROPIC_API_KEY` | Optional. Claude drafts findings from the visit note |
| `FIELDIQ_MODEL` | Optional. Default `claude-haiku-5-5` |

Without an API key, simple rules draft the findings. Either way the BDM must keep, edit or drop each one. With a key, visit notes are sent to Anthropic.

## Build an Android app

On a computer with the Android SDK and Java 17:

```sh
cd app
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

The APK is in `app/android/app/build/outputs/apk/release/`. The template signs it with a debug key, so create your own key before publishing it. `app.json` allows plain HTTP so the app can reach a computer on your Wi-Fi. Turn that off once the server has HTTPS.

## Checks

```sh
cd server && npm run typecheck && npm test
cd app && npm run typecheck && npm run bundle:android
```

Set `TEST_DATABASE_URL` to run the API tests on a PostgreSQL server. Use an empty database, because the tests write to it.

## Not done or not tested yet

- The app has not run on a phone. It was checked in a browser at 360 x 760. The camera scanner, real GPS, opening WhatsApp and secure sign-in storage need a phone test.
- Drafting with Claude was tested with stand-in replies, not the live service.
- Reminders are only recorded in the log. Nothing is sent to phones.
- There is no built-in speech to text. BDMs can use the microphone on their keyboard.
- There is no importer for real outlet and billing files.
- The minimum plan score is 30 in the sample data. The plan says 40. Managers can change it under Planning rules.
