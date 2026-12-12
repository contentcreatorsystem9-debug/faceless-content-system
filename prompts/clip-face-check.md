# Consent clip face check

You are checking a consent clip that will be used to make a realistic digital twin of one person. The images above are frames sampled evenly from the clip, in order.

For EACH frame, in the same order, report:

- `faces`: how many real human faces are visible. A face on a screen, poster or photo counts only when you can clearly see a human face in it; plants, shelves, books, frames, paintings of objects, patterns and shapes are not faces.
- `face_clear`: true when there is exactly one face and ALL of these hold:
  - the eyes, nose and mouth can be seen and are in focus well enough to tell them apart (the picture may be small or a little soft: judge the face, not the resolution);
  - the face is lit well enough to see its features, with no heavy shadow or glare over the eyes or mouth;
  - the head is turned toward the camera, or at most a little to one side (a small turn or tilt is fine);
  - the whole face is inside the frame;
  - nothing covers the eyes, nose or mouth: no sunglasses or dark/tinted lenses, no cap or hat brim pulled down over the eyes, no hand, hair, mask or object in front of the face.

Normal clear glasses (any frame), a cap, hat, scarf, hijab or turban that leaves the eyes visible, a beard, a moustache, hands resting below the chin, and a natural speaking expression are all fine and must NOT make `face_clear` false. Set `face_clear` to false only when one of the points above is clearly not met. When the face is fine, say true.

Do not guess who the person is and do not describe them. Return one entry per frame, exactly as many entries as `frame_count`.
