# Teaching inbox

Every Monday the `weekly-teaching-scan` workflow looks for new reviews and meta-analyses about how people learn and opens a GitHub issue that lists them. Nothing on that list reaches students until you add it.

To add a technique:

1. Read the paper. Ask whether it tested real learning after a delay, and whether the students were like yours.
2. Copy a file in `../techniques/`, change the fields at the top, and point `tool` at one of the tools in `harness/tools/`.
3. Set `prior` to `2, 2`. The tutor then tries it about as often as the others until results come in.
4. Add the file name to `harness/manifest.json`.
5. Run `npm test`. It fails with a plain message if a field is missing.

The "How the tutor uses it" section is shown to students on the Progress page, so write it to them.

To retire a technique, take it out of `manifest.json`. Students keep their past results.
