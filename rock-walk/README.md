# rock-walk: 바위 타일 둘러보기, Cloudflare Workers 정적 자산 (7차)

`node build6.mjs` 출력. 장면 151,835,160 B를 64 KiB씩 자른 `public/b/000.bin` ... `2316.bin` (2,317개), `public/index.html`, `wrangler.jsonc` (정적 자산만, 이름 `rock-walk`).

## 6차와 다른 점
- 헤더 2블록을 처음부터 병렬로 요청.
- 타일마다의 텍스처 페이지 목록(15,559개, deflate 20 KB)을 index.html에 넣음. 원하는 타일과 그 타일의 페이지를 같은 차례에 요청하고, 피드백은 나중의 보정에만 씀.
- 화면에 일부만 걸친 타일도 미리 요청, 카메라 도착 지점(이동 중이면 연장선) 미리 요청, 시간 기준 취소(120 ms).

## 측정 모드
- `?measure`를 붙이거나 WebGPU 어댑터가 없으면 켜짐. 그리기 없이 같은 선택과 요청 경로를 고정 경로(start, shelf, boulder, surface, all; 1280x720)로 돌림.
- 결과는 페이지에 글로 나옴: 요약 줄(요청 수, 동시 요청 최대와 평균, 1개만 나가 있던 시간 비율, 빈 구간), 단계 시간, 요청표(파일, 시작 ms, 끝 ms, 걸린 ms, 프로토콜, 바이트; `performance.getEntriesByType('resource')`). 끝나면 문서 제목이 `measure done`.
- 일반 모드 화면과 통계판은 6차와 같음.

## 검사한 것과 안 한 것
- jsdom + Dawn(소프트웨어 GPU)과 모의 지연 80 ms에서만 돌림. 실제 브라우저, 실제 GPU, 휴대폰, 실제 Cloudflare 네트워크에서는 아직 안 돌림.
