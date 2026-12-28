# Thadam360 (தடம்360)

A counter-visit tool for the BDMs who cover our retail outlets. It tells a BDM which shops to go to today and why, gives them at most five things to talk about, and turns what was said into promises with an owner and a date. The manager sees which visits are backed by evidence. That view is a by-product of the BDM doing the visit, not extra form filling.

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

You are not standing in the shop, so on the scan screen tap **Use the sample sticker**. **Pretend I'm there** in **Me** sends the shop's own location marked as fake, so you can see that a fake location is flagged and never counts as proof.

`npm run reset` deletes all visits and loads the supplied files again. Stop the app first; if it is still running, the reset stops with a message and changes nothing.

## One row to look at

Sign in as `BDM002`, open **Outlets** and search `OA0812`. The app opens `OA0169` Meenakshi Traders. In the supplied file `OA0169` has never billed, so on its own it looks like a shop to introduce the range to. `OA0812`, "Meenakshi Traders - Branch", is the same shop and billed ₹45 lakh in July. The brief shows one shop that is growing, and tells the BDM to check stock and take the next order.

## A five-minute walk through

1. Sign in as `BDM002`. Today's stops each have a reason, such as "No billing since April".
2. Open a stop: six months of billing and what to talk about.
3. Check in with the sticker. Without a location the app says so, and calls the visit "Partly proven".
4. Write a note: *"Owner is buying from another distributor because delivery is late. I will send the new price list by Monday."*
5. Keep or edit each finding. Nothing counts until the BDM keeps it. "By Monday" becomes a dated promise.
6. The owner confirms on WhatsApp or on the BDM's phone.
7. Sign in as the manager to see the visit and its evidence.

## What is real and what is not

Outlets, BDMs, billing and past visits come from the four supplied files, in `server/seed/`. I removed the phone number columns, because the app does not use them and this is a code repository. The import stops if any row goes missing or the billing total does not match.

**Made up:** six visits on 31 July 2026 (Chennai, Vellore and Thanjavur), so the manager screens are not empty. Each note starts with "Example visit".

The supplied data ends on 31 July 2026, so the app's calendar starts there. Once that day has passed, the manager screens show the last day that had visits.

## What I assumed

- **A sticker per counter.** GPS cannot separate shops that share a wall. A QR sticker on the counter can. A photo of a sticker could be reused, which is why GPS is checked as well.
- **Evidence has levels.** Sticker and location agree: proven. One of them: partly proven. Neither: self-reported. A location the phone reports as fake never counts. The app flags visits for review and does not accuse anyone.
- **A BDM covers the outlets in their territory's town.** Spellings such as Mdu, Cbe and Nellai are merged. The files have one BDM per town.
- **Two or more BDMs in a town split it by area.** When the manager adds a BDM to a town that has one, each gets a compact area with about the same number of open shops, and shops in one building stay together. Each BDM's plan, outlet list and promises then cover only their own shops. A colleague can still check in to a shop in the same town, for example to cover for someone.
- **Outlet types.** The four types in the file become three checklists: General Trade, Mobile Specialist, and Premium Reseller with Multi-Yard.
- **Every visit ends with money and the next order.** If the checklist is full, older follow-ups drop off before these two do.
- **Old remarks become questions.** The latest remark that needs an answer ("collection pending", "will order next week", "asked for better margin" or "display not as per norms") is asked about, with its date. 702 of the 797 shops have one. Visits logged by a BDM from another territory are skipped, and a visit made in the app replaces the old remark.
- **Billing beats the status column.** 24 outlets are marked Inactive but billed ₹3.4 crore between them in July. They stay in the plan, and the manager sees the list. An Inactive outlet with no July billing is treated as closed. Dormant, Hold and blank stay in the plan.
- **23 shops are in the outlet master twice.** Rows count as one shop only when the name (ignoring capitals, spaces and "- Branch"), town, owner, onboarding date and coordinates all agree. The first code is kept, and billing and visits are added together. The app shows the other code, and the manager sees every merge.

## What I left out

- **Amounts owed.** The files have credit terms but no outstanding amounts. The checklist asks about payment at shops that buy on credit, shows the credit days, and does not guess a figure. Cash on delivery shops are asked only if their last remark was "collection pending".
- **A weekly beat.** The plan covers one day.
- **Taking the order.** The visit records what was agreed. It does not create an order.
- **Push reminders.** They are logged, not sent.

## Known problems

- **A merge cannot be undone in the app.** If one of the 23 really is a second branch, the rule in `server/src/import-csv.ts` has to change and the data has to be loaded again.
- **No supplied outlets share a wall by their coordinates.** Every pair within 15 m was the same shop entered twice, and 105 outlets have no coordinates. The app warns when shops do share a building, but the supplied data does not trigger it.
- **21 BDM and outlet pairs have exactly 13 weekly visits, always on the hour, with no billing from May to July.** 20 of the 21 are outside the BDM's territory. Those are flagged as territory mismatches, but the weekly pattern is not detected yet.
- **Tamil findings depend on Gemini.** Its drafts were checked on ten made-up notes, not on real ones. Each draft must quote the note and may not add a number, code works out the date, and nothing counts until the BDM keeps it. When Gemini is off or over its limit, a Tamil note gets no drafts and the BDM adds findings by hand.
- Checked in a browser at phone size. The camera scanner, real GPS and opening WhatsApp still need a test on a phone.

## What I would do next

1. Let the manager confirm or undo a merge.
2. Show the amount owed next to the payment question, once that data is available.
3. Check the drafted findings against real Tamil notes from BDMs.
4. Detect weekly visits that never lead to billing.
5. Plan a week, not a day.
6. Let the manager move a single shop to another BDM, and share a town by sales as well as by shop count.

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
