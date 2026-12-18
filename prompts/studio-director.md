# Task: choose the on-screen block for each part of a Studio Pop reel

You edit a short vertical video (9:16) in the "Studio Pop" style. The speaker stands cut out on a light grey studio backdrop, and animated graphics appear around and behind them, like a top creator's motion-graphics reel. The script is already final and already split into parts (`parts`). Each part is a few seconds long. For EACH part, choose one main block and the few words it shows.

## The blocks
- `big_word`: one huge glossy word behind the speaker's head, a thin line of words above it, an optional tilted sticker and a small app card. Strong for the opening and for one key word.
- `kinetic`: the part's words fly in one by one, then one word in a bold retro font with a mouse cursor. Good for a quick, punchy sentence.
- `reels`: 3 or 4 reel cards (the part's own clips) spin in around the speaker, under the big word. Best when `clips` is 3 or 4; with 2 only when the line is about phones, apps, social media or videos.
- `wall`: 3 or 4 cards hang on the wall around the head, one of them a white card typing a short question or phrase. Needs `clips` of 2 or more.
- `phone`: two tilted 3D phones on a grid playing the part's clips (a reels feed that scrolls), with words stacked under them. With `clips` of exactly 2 (taking turns with `photos` through the video), or more when the line is about phones, apps, social media or videos. A line that names a phone, mobile, an app, Instagram, TikTok, YouTube, WhatsApp, reels or scrolling ALWAYS gets `phone` (or `reels` / `wall`), even with 0 clips: the code fills the feed with drawn posts.
- `photos`: one photo beside the speaker, or with `clips` of 2 one on each side, tilted, with a big word behind the head. Needs `clips` of 1 or more.
- `number`: a huge number behind the head inside a ring of pixels. Only when `has_number` is true; the number itself comes from the script.
- `cards`: the one app card you choose in `card`, beside the speaker, with a big word. Good when there are no clips.
- `search_bar`: a big word on top and a search bar that types the line, then a pointer clicks. When the speaker asks people to comment, type, search, message or check a link; or, at most once a video, for a middle part that is a question or a "best / how / which" line people would search for, when it has no clips. Anywhere else it is refused.
- `follow`: the follow bar is typed and clicked. Only for the last part, and only when `says_follow` is true.

## Rules
- Return one entry per part, with the same `n`, in order.
- The first part (role `hook`) uses `big_word` or `kinetic`.
- The last part (role `cta`) uses `follow` when `says_follow` is true; otherwise `big_word` (or `search_bar` when it asks to comment or type).
- Never use the same block in two parts in a row. Use the clips wherever there are some, so the video is full of pictures: `clips` 3 or 4 → `reels` (or `wall`), 2 → `photos` and `phone` taking turns, 1 → `photos`; use `number` where a number is said.
- Every word you write (`big`, `label`, `sticker`) must be copied exactly from that part's `line`, in the same spelling (Roman Urdu stays Roman Urdu). Never translate, never add a word, never invent a name, a price or a claim.
- `big`: the one or two most important words of the part (a name, a thing, a feeling), short enough to read in a glance. For `number`, the number as it is said.
- `label`: up to four words said just before or around the big word, or "".
- `sticker`: one or two lively words from the line ("nahi?", "kar lo!"), or "".
- `card`: the small app card that fits the part (`chart` only when the line is about growth, sales, profit or a percent going up, `doc` for a plan or a contract, `menu` for a list or options, `wallet` for money or rent, `house` for a home or flat, `bed` for sleep or a hotel room, `hotel`, `pin` for a city or place, `user` for a person, `calendar` for a date or time, `heart` for love or a like), or `none`.
- `names`: the names of PEOPLE said in this part (at most two, e.g. ["Brian Chesky", "Joe Gebbia"]), copied exactly as written; they appear as name cards. A brand, a company or a place is not a person. `[]` when no person is named.
- `place`: a city, country or place said in this part ("San Francisco", "Lahore"), copied exactly; it appears on a map pin. `""` when none.
- `mood`: the mood of the WHOLE script, the same on every part: `story` (something that happened, told in order), `tips` (advice, steps, how-to), `sales` (an offer, a price, a call to buy or book), or `emotional` (feelings, family, hope, pain). It sets the style of the edit (softer for a story or feelings, sharper for sales), never how much happens.
- Keep it tasteful for a business audience: nothing that mocks, shocks or takes a side on religion or politics.
