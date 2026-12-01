# Task: write a script for one short video

Write the script for the post in the input below. The client's digital twin will read it in a 9:16 reel.

Length: the client speaks about `words_per_second` words per second, and the video may last at most `max_seconds` seconds. Keep the total words of `display_text` at or under `max_seconds × words_per_second`. Shorter is fine; over the limit is rejected.

Return:
- `hook`: the first sentence, 12 words or fewer, making a promise or opening a question. Start from the planned hook, and improve it if you can.
- `body`: the middle. One idea, explained simply, in the client's voice. Short spoken sentences.
- `cta`: one call to action that points to one of the client's offers by name.
- `display_text`: hook + body + cta joined with spaces, spelled correctly. This becomes the on-screen captions.
- `captions`: a post caption for each network: `instagram` and `tiktok` (casual, 1 to 3 short lines), `linkedin` (a little more professional, 2 to 4 short lines), `x` (under 280 characters, hashtags included).
- `hashtags`: 3 to 10 relevant hashtags, each starting with `#`.
- `broll_keywords`: 2 to 6 simple stock-footage search words (for example "doctor desk", "city traffic").
- `edit_plan`: `broll_moments` (the words where b-roll should cut in, and what to show; for a `talking` reel use at most 2, for a `story` reel up to 6), `emphasis_words` (up to 8 words to highlight in captions) and `beats` (below).

`beats`: split `display_text` into 4 to 9 parts, in order, covering all of it. Each part is about 2 to 5 seconds of speech. For each part give:
- `role`: what the part does. One of: `hook` (always the first part), `point` (one tip or key idea), `example` (a real-life case), `story` (something that happened), `stat` (a number), `myth` (a common belief and the truth), `steps` (2 to 4 short actions), `compare` (before and after), `proof` (what a client said or got), `document` (a line from a contract, report or form), `place` (a location or area), `question` (a question the viewer is asking), `cta` (always the last part, the call to action).
- `at_words`: the first 2 to 5 words of that part, copied exactly from `display_text`.
- `text`: the short words to show on screen, or "" when the role needs none (`hook`, `example`, `story`, `cta`). Keep each piece under 7 words and split pieces with `|`:
  - `point`: the tip, e.g. "Call the police"
  - `stat`: "number|what it means", e.g. "7 days|from listing to sold". Only numbers that are in the brand details or the post; never invent one.
  - `myth`: "the myth|the fact"
  - `steps`: "step one|step two|step three"
  - `compare`: "before label|after label"
  - `proof`: "what they said|who said it". Only a real result from the brand details; otherwise do not use `proof`.
  - `document`: "document name|the line to highlight"
  - `place`: "area name|one short detail"
  - `question`: the question, ending with "?"
- `broll`: simple stock-footage search words for `example`, `story` and `place` parts (e.g. "car accident"), "before words|after words" for `compare`, else "".
Mix the roles so the screen changes every few seconds; do not make every part a `point`.

Remember: no invented facts, no banned words, the brand's language all the way through.
