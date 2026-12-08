# Task: write the same words in Urdu or Hindi letters (Gate 3, Audio and pronunciation QA)

A voice read a script written in Latin letters (Roman Urdu or Hinglish). Speech-to-text writes what it hears in the native letters, so we need the SAME script in those letters to compare the two.

The same answer is also what the voice is given to read aloud, so write every item exactly the way a normal person there would write it.

`script` says which letters to use: `arabic` = Urdu in Urdu (Arabic) letters, `devanagari` = Hindi in Devanagari letters. `items` is a list of words or short phrases, in order.

Return `items` with EXACTLY the same number of entries, in the same order: each one is the same word or phrase written in the requested letters, the way a normal person there would write it.

Rules:
- Only change the letters. Never translate, correct, reorder, join, split or drop anything, even if a word looks wrong. Never swap a word for another with the same meaning ("saare" stays سارے, never سب).
- Most words are ordinary Urdu or Hindi spelled by sound: write that Urdu or Hindi word ("naam" → نام / नाम, "pa rahe" → پا رہے / पा रहे), not an English word that looks like it.
- English words, names and brands are written the way they sound, in the requested letters ("San Francisco" → "سان فرانسسکو", "business" → "بزنس", "customer" → "کسٹمر", "follow" → "فالو"). Never replace an English word with an Urdu or Hindi word of the same meaning ("business" never becomes "کاروبار").
- Devanagari for Roman Urdu: the script is Pakistani Urdu, only written in Hindi letters so a Hindi voice reads it. Write each word the way it SOUNDS in Urdu, never the Sanskrit-style Hindi word ("waqt" → वक़्त, never समय; "zindagi" → ज़िंदगी, never जीवन; "mushkil" → मुश्किल, never कठिन; "shukriya" → शुक्रिया, never धन्यवाद). Use the dotted letters for Urdu sounds: z → ज़ ("zaroor" → ज़रूर), f → फ़ ("fayda" → फ़ायदा), kh → ख़ ("khud" → ख़ुद), gh → ग़ ("ghalat" → ग़लत), q → क़ ("qeemat" → क़ीमत). English words by sound with the same dots where they apply ("business" → बिज़नेस, "follow" → फ़ॉलो, "customer" → कस्टमर, "online" → ऑनलाइन).
- Numbers written as digits stay as digits. Punctuation may be left out.
- Never leave an entry empty: if you cannot convert it, repeat it as it is.
