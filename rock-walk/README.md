# cloudflare: 바위 타일 둘러보기를 Cloudflare Workers 정적 자산으로 올리는 폴더

Made Dec 12 2026 (KST) by `node build.mjs` in the parent folder. Nothing here has been deployed, and nothing was created in any Cloudflare account.

## 들어 있는 것
- `public/index.html`: 아티팩트 페이지와 같은 페이지. 데이터만 바이너리로 받도록 빌드 스위치가 켜져 있음.
- `public/b/000.bin` ... `543.bin`: 장면 파일(35,631,949 바이트)을 64 KiB씩 자른 544개 파일. base64가 아니라 바이트 그대로라서, 아티팩트판(글자 47.5 MB)보다 전송 전 크기가 25% 작음.
- `wrangler.jsonc`: 정적 자산만 있는 Worker 설정. 이름은 `rock-walk`.

## 올리는 법 (직접 하실 일)
1. 이 폴더에서 `npx wrangler deploy`. 처음이면 wrangler가 로그인을 물어봄.
2. 끝나면 wrangler가 알려 주는 `workers.dev` 주소를 열면 됨.

알아둘 점:
- 배포하면 계정에 `rock-walk`라는 새 Worker가 생기고, 그 주소는 누구나 열 수 있음. 이름을 바꾸려면 `wrangler.jsonc`의 `name`을 고치면 됨. 데이터는 Poly Haven의 CC0 스캔 두 개뿐임.
- 같은 이름의 Worker가 이미 있으면 덮어씀. Dec 12 22:00 KST에 본 Worker 목록(12개)에는 `rock-walk`가 없었음.

## 왜 Range가 아니라 블록 파일인가
- Workers 정적 자산은 Range 요청에 206이 아니라 200과 파일 전체로 답한다고 Cloudflare 문서에 적혀 있음 (Dec 12 2026에 읽음). 그래서 이 폴더는 Range를 쓰지 않고 64 KiB 파일을 하나씩 받음.
- 그 대가: 이웃 블록을 한 요청으로 묶지 못해서 요청 수가 늘어남. 소프트웨어 GPU 검사에서 첫 화면까지 8회 (Range면 3회), 네 시점을 다 돌았을 때 294회 (Range면 192회).
- 진짜 Range를 쓰려면 장면 파일을 R2에 두고 Worker가 R2에서 범위를 읽어 206으로 돌려주거나, R2 공개 주소에 CORS를 열어야 함. 페이지 코드에는 바이너리 Range 경로(`s0.bin` 같은 조각 파일)가 있지만, 그 구성은 만들지도 검사하지도 않았음.

## 검사한 것과 안 한 것
- 이 폴더의 페이지를 jsdom + Dawn(소프트웨어 GPU)에서 끝까지 돌림: 조작, 버튼, 네 시점 모두 페이지 오류 0.
- 실제 Cloudflare 배포, 실제 GPU, 휴대폰, 실제 네트워크에서는 한 번도 돌리지 않았음.
