# 內建背景配樂授權紀錄

本目錄的配樂皆為 **CC0 1.0 Universal（公眾領域貢獻宣告）**，可免署名、可商用。
全文：<https://creativecommons.org/publicdomain/zero/1.0/legalcode>

所有檔案都以 FFmpeg 轉為 48 kHz、stereo、128 kbps MP3，並以 `loudnorm=I=-16:TP=-1.5:LRA=11` 做響度正規化，同時移除原始中繼資料與封面圖。

| 檔案 | 原始曲目 | 作者 | 來源 |
| --- | --- | --- | --- |
| `corporate-bright.mp3` | Horizon Monolith | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/horizon-monolith.mp3) |
| `corporate-clean.mp3` | Evergreen (Open Road) | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/evergreen-open-road.mp3) |
| `upbeat-energy.mp3` | Overdrive Signal Lost | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/overdrive-signal-lost.mp3) |
| `upbeat-playful.mp3` | Here We Go | FreePD.com（Kevin MacLeod） | [geograms/geogram@4acadfa](https://github.com/geograms/geogram/blob/4acadfa80ce56d74ee93dbd04007324f090b2aaa/sounds/upbeat/here_we_go.mp3)，典藏於 <https://archive.org/details/freepd> |
| `warm-chill.mp3` | Afterglow Vast | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/afterglow-vast.mp3) |
| `calm-ambient.mp3` | Quiet Room | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/quiet-room.mp3) |
| `lofi-focus.mp3` | Bedroom Window (Outlands) | AERIS MUSIC | [farmmer938-lgtm/aeris-cc0-music@51ab767](https://github.com/farmmer938-lgtm/aeris-cc0-music/blob/51ab767ca32558ae5686344fc3b29c7a4498b145/tracks/bedroom-window-outlands.mp3) |

更換或新增曲目時，同步更新 `api/_shared/videoBgm.js` 的 `BGM_TRACKS` 與本表。
