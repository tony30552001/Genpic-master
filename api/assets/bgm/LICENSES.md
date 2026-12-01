# 內建背景配樂授權紀錄

本目錄的配樂皆為 **CC0 1.0 Universal（公眾領域貢獻宣告）**，可免署名、可商用。
全文：<https://creativecommons.org/publicdomain/zero/1.0/legalcode>

所有檔案都以 FFmpeg 轉為 48 kHz、stereo、128 kbps MP3，並以 `loudnorm=I=-16:TP=-1.5:LRA=11` 做響度正規化，同時移除原始中繼資料與封面圖。FreePD 曲目另外去除開頭靜音，超過 90 秒者截至 90 秒並於最後 3 秒淡出。

| 檔案 | 原始曲目 | 作者 | 來源 |
| --- | --- | --- | --- |
| `corporate-bright.mp3` | Inventing Flight | FreePD.com（Bryan Teoh） | [archive.org/details/freepd](https://archive.org/download/freepd/upbeat/Inventing%20Flight.mp3) |
| `corporate-clean.mp3` | From Page to Practice | FreePD.com（Bryan Teoh） | [archive.org/details/freepd](https://archive.org/download/freepd/upbeat/From%20Page%20to%20Practice.mp3) |
| `upbeat-energy.mp3` | Funkeriffic | FreePD.com（Kevin MacLeod） | [archive.org/details/freepd](https://archive.org/download/freepd/misc/Funkeriffic.mp3) |
| `upbeat-playful.mp3` | Here We Go | FreePD.com（Kevin MacLeod） | [geograms/geogram@4acadfa](https://github.com/geograms/geogram/blob/4acadfa80ce56d74ee93dbd04007324f090b2aaa/sounds/upbeat/here_we_go.mp3)，典藏於 <https://archive.org/details/freepd> |
| `warm-chill.mp3` | Wisdom in the Sun | FreePD.com（Kevin MacLeod） | [archive.org/details/freepd](https://archive.org/download/freepd/misc/Wisdom%20in%20the%20Sun.mp3) |
| `calm-ambient.mp3` | Infinite Peace | FreePD.com（Kevin MacLeod） | [archive.org/details/freepd](https://archive.org/download/freepd/misc/Infinite%20Peace.mp3) |
| `lofi-focus.mp3` | Meditating Beat | FreePD.com（Kevin MacLeod） | [archive.org/details/freepd](https://archive.org/download/freepd/electronic/Meditating%20Beat.mp3) |

更換或新增曲目時，同步更新 `api/_shared/videoBgm.js` 的 `BGM_TRACKS` 與本表。
