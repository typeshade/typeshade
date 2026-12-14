# cloudflare: 바위 타일 둘러보기 6차 빌드 (Cloudflare Workers 정적 자산)

Dec 14 2026 17:45 KST, `SCENE=data4/scene.bin node build6.mjs` (round6/build/build6.mjs). 배포하지 않았고, 어떤 브랜치에도 올리지 않았고, Cloudflare 계정에 아무것도 만들지 않았음.

## 들어 있는 것
- `public/index.html` (141,835 B): 아티팩트 6차와 같은 페이지 코드. 데이터를 바이너리 64 KiB 블록 파일로 받는 스위치가 켜져 있음 (Range 안 씀).
- `public/b/000.bin` ... `2316.bin`: 장면 파일 151,835,160 B를 64 KiB씩 자른 2,317개 파일.
- `wrangler.jsonc`: 정적 자산만 있는 Worker, 이름 `rock-walk` (지금 공개된 2차와 같은 이름이라 배포하면 덮어씀).
- 데이터는 Poly Haven CC0 스캔 두 개(coast_rocks_05, namaqualand_boulder_05)의 8K 원본에서 구운 것뿐.

## 올리는 법 (직접 하실 일)
이 폴더에서 `npx wrangler deploy`.

## 검사한 것 (Node + jsdom + Dawn 소프트웨어 GPU, 지연 80 ms, 요청당 6 MB/s 흉내, 실제 브라우저 아님)
- 같은 경로(시작, 선반, 작은 바위, 표면, 빠른 이동): 모든 단계 정착, 페이지 오류 0.
- 첫 화면 911 ms, 1.3 MB, 20 요청. 전체 33.8 MB, 515 요청, 쓰지 않은 바이트 0.9 MB.
- 같은 경로의 아티팩트판: 47.2 MB, 143 요청 (base64에 5블록 묶음이라 안 쓰는 이웃 블록 14.9 MB).
- 텍스처 GPU 메모리 26.0 MB (BC 압축), 화면에서 선명 100%.

## 검사 안 한 것
실제 Cloudflare 배포, 실제 GPU, 휴대폰(ETC2 경로), 실제 네트워크와 HTTP/2 다중화.
