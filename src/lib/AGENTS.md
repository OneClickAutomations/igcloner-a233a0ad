# Film audio and paired-still boundaries
- Animation progress uses revision-matched saved attempt states and completed-clip percentages, including submission/recovery states; batch clicks wait for each accepted clip before submitting the next, preventing sequential-lock errors and false completion.
- Film audio uses atomic attempt-scoped video debits/refunds; browser normalization feeds a private single mix to Shotstack so music, narration and timed effects are not doubled.
- Create shots require separately approved start/end stills; the end uses its own start reference and a key moment shares the intermediate still across consecutive scenes.
- reel-plan.ts (browser-safe) cuts a faithful reel into 4–10s clips that sum to the source length or the owner's chosen length (max 60s); later parts of a shot start on the previous part's end still, and browser-captured source frames at each clip boundary guide the pictures, so quotes, storyboard and stills share one plan.
