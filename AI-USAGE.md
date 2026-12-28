# AI usage

<!-- BEFORE SUBMITTING: replace every line marked TODO. Only you know these. -->

## Tools, and what I had them do

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Reviewed the build against the brief, using the supplied files. Then fixed what it found: the CSV import, the check-in map, the manager dates, the one-command start, and the first draft of the README and this file |
| TODO: tool used for the first version | TODO: what you asked it to build |
| TODO: any design or planning tool | TODO |

AI inside the product:

- **Gemini** writes the manager's daily digest. Fixed rules write it when there is no key.
- **Sarvam** turns voice notes into text.
- **No model drafts the BDM's findings.** Rules do, and the BDM keeps, edits or drops each one. I tried Gemini here and took it out. TODO: say why, in one sentence.

## Where the AI was wrong

TODO: confirm that AI wrote the first version of `import-csv.ts`. If it did not, use another example.

**What happened.** The import script recognised the outlet file by its "Outlet Code" and "Outlet Name" columns. The visit log has both columns too. So the script read 5,904 visits as if they were outlets, loaded no visits at all, and printed "Import complete".

**How it was caught.** By running it on the supplied files and comparing its counts with the files: 5,904 outlets against 820 in the outlet master, and 0 visits against 5,904.

**What changed.** Each file is now recognised by columns no other file has. The import stops if a file is missing or if the number of rows loaded differs from the file. A test covers this in `server/test/import.test.ts`.

A second one: the check-in screen filled in "11 m away, accurate to 12 m" when the phone had no location, and said the sticker and GPS agreed. It was caught by checking in with location switched off. The map now shows only what was measured.
