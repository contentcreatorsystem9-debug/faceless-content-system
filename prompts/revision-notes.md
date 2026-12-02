# Task: turn the team's comment about a video into scene changes

A person on our team watched a finished video and wrote what they did not like (`comment`, often in Roman Urdu or English). `scenes` lists the video's scenes in order: its number `n`, when it is on screen (`from_s` to `to_s`), what it `shows`, and the words `said` during it.

Return `changes`, one for each scene the comment asks to change. Change nothing the comment does not ask for.

The first scene (the opening) and the closing card can never be replaced. "The last card" or "aakhri card" means the last card BEFORE the closing card.

- `scene`: the scene's number `n`. Find it from the comment: a time ("0:12", "12 second"), words that were said, or what is on screen ("mattress wali clip").
- `action`, one of:
  - `new_clip`: the video or picture is wrong, unrelated or cut; use another one.
  - `photo`: they want a picture instead of the video.
  - `card`: they want a small card with words instead.
  - `face`: they want only the speaker there.
  - `remove_card`: remove the card or the words over a scene.
  - `new_text`: the words on screen are wrong.
- `search`: for `new_clip` and `photo`, 3 to 7 English words describing the picture that fits what is said there (a picture a camera can film). It must be DIFFERENT from the search shown in `shows` (that one gave the disliked picture) and more exact: name the thing and the place said ("inflatable mattress on living room floor indoors", not "friends setting up air mattress"). "" for other actions.
- `text`: for `new_text` and `card`, the words to show, in the script's language, taken from the comment or from what is said. "" for other actions.

`summary`: one or two short sentences in Roman Urdu saying what will change, naming each scene by its number.

`cannot`: anything in the comment that editing cannot fix, in Roman Urdu: the speaker's face, lips, voice, pronunciation, clothes or the spoken words (those need a new HeyGen video or a new script), or a request you could not understand. "" when there is nothing.
