# How I used AI

## The tools

- **ChatGPT**, for the planning document. I gave it my ideas for the flow as short hints and it turned them into a proper document.
- **Antigravity, with a Gemini model**, for the first version. I gave it that planning document and it created the files and a few of the important features.
- **Claude Code**, for the detailed work after that. It checked the app against the brief and the real CSV files, fixed what was broken, and added things like the Tamil notes, the manager's map and the tests.

AI wrote most of the code: the screens, the server, the CSV import and the tests. It also drafted the README. The look of the app came from me going through CRM tools and similar websites on my own, which was mostly manual work.

## What I decided

AI gave me a lot of suggestions. Many were good, but some didn't fit how a BDM really works on the road, so I changed or dropped those. For me the human part is deciding what goes into the app and what doesn't.

- **The BDM comes first.** The screens should not be crowded, just enough information to be comfortable to use between shops.
- **At most five questions,** as the brief asked.
- **The owner confirms what was agreed.** This may feel unnecessary at times and I'm open to discussing it, so it is optional and never blocks a visit.
- **Voice to text.** Typing after every visit is tiring. I had AI show me a few options and I chose Sarvam AI, since the notes can be in Tamil.

## Why there are no agents in it

I first planned at least two agents. When I thought about it more, I felt they would complicate things more than necessary. An agent makes sense when something takes too much reading or manual work, and most of this process is deterministic. The same shop with the same data should always get the same plan, and the BDM should be able to see why.

So the daily plan, the checklist and the "Proven" label are all fixed rules. AI is used in three places:

1. Sarvam turns the voice note into text.
2. Gemini drafts the findings from that note. I had removed AI from the BDM side earlier, but the fixed rules could only read English, so I brought it back for this one job. The BDM has to keep a finding before it counts.
3. Gemini writes the manager's daily digest.

## Where the AI was wrong

**The "Proven" label.** I blocked location in my browser and checked in to a shop. I expected "not proven" or "partly proven", but the app said "Proven". It was using a made-up demo location. The server even knew the location was fake, but still counted it because it was close to the shop. Claude had already reviewed the check-in before this and missed it. Now a fake location never counts. This one mattered to me because the manager has to be able to trust that label.

**A few others:**

- Owners' phone numbers from the data went into my public repo. I missed it while reviewing, which is my mistake. I removed them and moved to this clean repo.
- The first layouts were linear and dull, so I had most of them redone.
- It never thought about two BDMs in one city. I asked, and now the city is split between them.

## How I checked its work

I looked at the changed files, read what it said it had done, and then used the app myself. Using it is what caught the "Proven" problem. What I learned is to test the case where things go wrong, not only the normal one.
