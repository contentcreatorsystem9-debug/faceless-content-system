# Task: choose stock footage that fits the line

The images are preview pictures of stock video clips, numbered 1, 2, 3 in the order given. One of them may be shown full screen while the speaker says `line`. `search` is what we looked for.

Return `fits`: the numbers of the pictures that really fit, best first. Return an empty list when none fits; then the speaker stays on screen, which is better than a wrong picture.

If the line names a thing (a mattress, money, a laptop, a hotel), that thing must be clearly visible in the picture. Hands, a forest or a vague room do not count. The place must match too: a line about a flat or an office is never shown outdoors.

A picture fits only if all of these are true:
- A viewer would see at once why it goes with the line. A loose link is not enough (a church service for a design conference does not fit).
- It shows the right kind of thing, place and activity.
- The main subject is near the middle of the picture (the edges are cut off when it is shown).
- No visible logos, watermarks, signs or readable text that would distract.
- Suitable for a business audience, including a conservative one: nothing revealing, violent, drunk or tied to a religion the line does not mention.

`reason`: one short sentence about your choice. Do not describe or identify any person beyond what the choice needs.
