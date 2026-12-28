# Thadam360 (தடம்360)

Thadam360 is an app for the BDMs who go shop to shop for us. It tells them which shops to visit today and why, gives them at most five things to talk about, and turns what was said into promises with a name and a date on them.

I built it for the BDM first. The manager also gets to see which visits have proof behind them, but that comes from the BDM just doing the visit, not from filling extra forms.

**Live app:** https://thadam360.expo.app. The sign-ins are in the table below.

## Run it

You need [Node.js](https://nodejs.org) 22.9 or newer. From this folder:

```sh
npm start
```

The first run installs everything, builds the app and loads the four supplied CSV files. When it prints `Open the app`, go to **http://localhost:4000**. No keys, database or settings are needed.

| Sign in as | Code | PIN or password |
|---|---|---|
| Prakash M, Madurai | `BDM002` | `1234` |
| Any other BDM | `BDM001` to `BDM012` | `1234` |
| Manager | choose "Sign in as a manager" | `manager-demo` |

You won't be standing in the shop when you try this, so on the scan screen tap **Use the sample sticker**. There is also **Pretend I'm there** under **Me**. It sends the shop's own location marked as fake, so you can see that a fake location gets flagged and never counts as proof.

`npm run reset` deletes all visits and loads the supplied files again. Stop the app first; if it is still running, the reset stops with a message and changes nothing.

## One row to look at

Sign in as `BDM002`, open **Outlets** and search `OA0812`. The app opens `OA0169` Meenakshi Traders instead, and that is on purpose.

In the supplied file `OA0169` has never billed, so on its own it looks like a new shop that needs an introduction. But `OA0812`, "Meenakshi Traders - Branch", is the same shop entered twice, and it billed ₹45 lakh in July. If the app missed this, the BDM would walk in and introduce the range to one of our good customers. So the app shows it as one growing shop and tells the BDM to check stock and take the next order.

## A five-minute walk through

1. Sign in as `BDM002`. Today's stops each have a reason, such as "No billing since April".
2. Open a stop: six months of billing and what to talk about.
3. Check in with the sticker. Without a location the app says so, and calls the visit "Partly proven".
4. Write a note: *"Owner is buying from another distributor because delivery is late. I will send the new price list by Monday."*
5. Keep or edit each finding. Nothing counts until the BDM keeps it. "By Monday" becomes a dated promise.
6. The owner confirms on WhatsApp or on the BDM's phone.
7. Sign in as the manager to see the visit and its evidence.

## What is real and what is not

The outlets, BDMs, billing and past visits all come from the four supplied files, in `server/seed/`. I removed the phone number columns because the app doesn't use them and they shouldn't be in a code repository. The import stops if any row goes missing or the billing total doesn't match.

**Made up:** six visits on 31 July 2026 (Chennai, Vellore and Thanjavur), just so the manager screens are not empty. Each of those notes starts with "Example visit".

The data ends on 31 July 2026, so the app's calendar starts there. Once that day has passed, the manager screens show the last day that had visits.

## What I assumed

**About visits**

- **Every counter has a sticker.** GPS can't tell apart two shops that share a wall, but a QR sticker on the counter can. Someone could reuse a photo of the sticker, so GPS is checked as well.
- **Proof has levels.** If the sticker and location agree, it is proven. Only one of them, partly proven. Neither, self-reported. A fake location never counts. The app only flags a visit for review, it doesn't accuse anyone.
- **Every visit ends with money and the next order.** If the checklist is full, older follow-ups drop off before these two do.
- **Old remarks become questions.** If the last remark was "collection pending", "will order next week", "asked for better margin" or "display not as per norms", the BDM is asked about it, with its date. 702 of the 797 shops have one. I skip visits logged by a BDM from another territory, and a new visit in the app replaces the old remark.

**About BDMs and shops**

- **A BDM covers the shops in their territory's town.** Spellings like Mdu, Cbe and Nellai are merged. The files have one BDM per town.
- **If a town has two or more BDMs, they split it by area.** Each one gets about the same number of open shops, and shops in the same building stay together. Their plan, shop list and promises then cover only their own shops. A colleague in the same town can still check in, in case they are covering for someone.
- **The four outlet types become three checklists:** General Trade, Mobile Specialist, and Premium Reseller together with Multi-Yard.

**About the data**

- **I trust billing more than the status column.** 24 outlets are marked Inactive but billed ₹3.4 crore between them in July. They stay in the plan and the manager can see the list. An Inactive outlet with no July billing is treated as closed. Dormant, Hold and blank stay in the plan.
- **23 shops are in the outlet file twice.** I count two rows as one shop only when the name (ignoring capitals, spaces and "- Branch"), town, owner, onboarding date and coordinates all match. The first code is kept and the billing and visits are added together. The app shows the other code, and the manager can see every merge.

## What I left out

- **The amount owed.** The files have credit days but not what each shop owes, and I didn't want the app to guess a number in front of the owner. So it asks about payment at shops that buy on credit and shows the credit days. Cash on delivery shops are asked only if their last remark was "collection pending".
- **A weekly beat.** For now the plan covers one day.
- **Taking the order.** The visit records what was agreed but doesn't create an order.
- **Push reminders.** They are logged, not sent.

## Known problems

- **A merge can't be undone in the app.** If one of the 23 really is a second branch, the rule in `server/src/import-csv.ts` has to change and the data has to be loaded again.
- **The supplied data has no shops that share a wall.** Every pair within 15 m turned out to be the same shop entered twice, and 105 outlets have no coordinates. The app does warn when shops share a building, but you won't see it with this data.
- **Some old visits look too regular.** 21 BDM and outlet pairs have exactly 13 weekly visits, always on the hour, with no billing from May to July. 20 of the 21 are outside the BDM's territory, so those are flagged for that, but the app doesn't catch the weekly pattern itself yet.
- **Tamil findings depend on Gemini.** I have only checked it on ten made-up notes, not real ones. To keep it safe, each draft must quote the note and can't add a number, code works out the date, and nothing counts until the BDM keeps it. If Gemini is off or over its limit, a Tamil note gets no drafts and the BDM adds the findings by hand.
- **It needs a proper phone test.** I checked it in a browser at phone size. The camera scanner, real GPS and opening WhatsApp still have to be tried on a phone.

## What I would do next

1. Let the manager confirm or undo a merge.
2. Show the amount owed next to the payment question, once we have that data.
3. Check the findings against real Tamil notes from BDMs.
4. Catch the weekly visits that never lead to billing.
5. Plan a full week, not just a day.
6. Let the manager move one shop to another BDM, and split a town by sales as well as by number of shops.

## How it is built

- `app/`: Expo and React Native, TypeScript. Runs in a browser and builds for Android.
- `server/`: Fastify and PostgreSQL. Without `DATABASE_URL` it runs an embedded PostgreSQL in `server/data`.

Optional settings go in a `.env` file in this folder:

| Variable | Use |
|---|---|
| `SARVAM_API_KEY` | Turns voice notes into text. Audio is sent to Sarvam. Without it, notes are typed |
| `GEMINI_API_KEY` | Drafts findings from visit notes in Tamil, English or both, and writes the manager's daily digest. Visit notes and figures are sent to Google. Without it, or when Gemini is busy, fixed rules do both, and they read English notes only |
| `DATABASE_URL` | A PostgreSQL server to use instead of the embedded one |
| `PUBLIC_URL` | Address put in owner links. Owners must be able to open it |
| `MANAGER_PASSWORD` | Replaces `manager-demo` |
| `PORT` | Default 4000 |
| `DEMO` | `off` starts with an empty database and no sample shortcuts. Needs `MANAGER_PASSWORD` |

Tests: `npm test`, after the first `npm start`.

To load the same four files from another folder: `npm --prefix server run import -- <full path to the folder>`. This replaces the data that is there.
