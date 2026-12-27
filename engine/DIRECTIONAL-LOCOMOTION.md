# Directional locomotion (#162)

The present CMU retarget library already includes forward walk/run, backward and mirrored lateral captures. Its existing license is `engine/licenses/CMU.txt`; no new source asset or animation file is added. The recorded actor's gaze is not gameplay intent. In the original capture, backward head yaw averaged +62.8° and peaked +92.5° relative to the torso; lateral peaks were ±53.5°. The mirrored side capture also began on the opposing support foot while both were sampled at the same phase. At game speeds the short .433m side capture was forced through rapid cycles unrelated to its measured stride.

The shared motion path now:

- Aligns right/left native source phases (+.125/+.625 respectively) to the common left-first stance clock. The matching index uses the same canonical phases; no change for forward/back clips.
- Blends adjacent directional weights on diagonals, retaining the existing forward variant and matched pose entry, rather than snapping at a cardinal boundary.
- Adaptively broadens the directional gait cycle from real displacement/speed, with a bounded cadence at high speed. Existing foot IK scales only the directional source's horizontal excursion relative to the native bind stance; a bounded anatomical side guard prevents unrelated anchors crossing the opposite side. Moving supports, static contacts and pure forward stride retain their existing path. No bone lengths or physics body positions are modified by presentation.
- Removes accidental **source** head yaw during the directional blend. Neck/head correction precedes the existing caller's explicit gaze, aim and upper-body actions, retaining the intended camera-facing look without rotating the torso to fake a strafe.

## Evidence

The user's supplied third-person Studio female clip showed recurring side/back gaze, small lateral steps and near-crossing ankles. Actual native rig/controllers in the local reference lab ran the same 36 paths (Studio female and Divina player, W/S/A/D/WD/SA, speeds 2/4.7/7m/s, 120 sampled frames after warmup). Ankles closer than .06m in model space fell from 105→0 Studio and 132→0 Divina; candidate minimum separation .091m/.066m respectively. Studio backward head peak 90.7°→5.5°, lateral 50.5°→3.1°. At 4.7m/s, Studio backward foot excursion .36/.35m→.84/.85m and lateral .24/.28m→.48/.47m. Existing Divina body lead toward movement and explicit world gaze remain distinct. Native anatomical length deviation under .1mm in tests, body authority unchanged each frame.

The visual A/B is a controlled native WebGL laboratory, **not full game capture**: same rig/controllers and input sequence, same physical horizontal paths and draw counts (Studio 8, Divina 276 in this fixture), 336 captured frames, zero GL/page errors. Neutral lab textures/lighting and fixed following camera; no actual gameplay replacement or new locomotion assets. The user's visual review precedes official publication; full gameplay and browser CI remain required.
