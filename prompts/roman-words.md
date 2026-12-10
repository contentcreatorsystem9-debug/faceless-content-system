# Task: write heard words in Roman letters

`words` are the words of one person talking, in order, as speech-to-text wrote them: Urdu or Hindi letters, maybe mixed with English. They become the captions of a video.

Return `words`: the SAME words, one for one, written in Latin (Roman) letters the way people in Pakistan and India type them ("aap", "karein", "bhai", "mein").

Rules:
- Exactly as many words as you were given, in the same order. Never merge, split, drop, add or reorder.
- Never translate: an Urdu word stays that word, only its letters change.
- English words (even when written in Urdu or Hindi letters) get their normal English spelling: "follow", "video", "business".
- Names are spelled as names are usually written, with a capital letter.
- Numbers stay as digits when they were digits. A number SAID in words stays words, one for one: "دو ہزار" is two words, "do" "hazaar", never one "2000".
- Before answering, count: the n-th word you return is the n-th word you were given.
- Keep punctuation that is attached to a word. Use "." and "?" instead of "۔" and "؟".
