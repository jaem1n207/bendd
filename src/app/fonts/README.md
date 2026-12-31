# 수동 웹폰트 생성

런타임은 `generated.css`, `generated.ts`, `generated-manifest.json`과
`public/fonts/optimized/`의 커밋된 파일만 사용한다. `dev`와 `build`에서는
폰트를 처리하거나 Google Fonts에 접속하지 않는다.

```sh
python3 -m venv .font-tools-venv
source .font-tools-venv/bin/activate
python -m pip install -r scripts/font-requirements.txt
pnpm install --frozen-lockfile
pnpm fonts:optimize
```

본문·Craft·컴포넌트 문구, inline/CSS 굵기·축·OpenType 설정, 원본 폰트가
바뀌면 다시 실행하고 생성 결과를 함께 커밋한다. 수동으로 관리하는
`FEATURES`, 축 사용 범위와 `CORE`, UI/Home 수집 범위도 그때 검토한다.
`scripts/generate-home-font.mjs`와 `pnpm fonts:home`은 같은 수동 작업의 호환 진입점이다.

원본 Pretendard와 라이선스는 이 디렉터리에, 기존 홈 장식 폰트와 라이선스는
`public/fonts/`에, 기존 Google Fira Mono 3.206의 21개 입력 파일은
`scripts/font-sources/fira/`에 보관한다. 생성물의 내부 이름은 OFL Reserved
Font Name을 사용하지 않는 Bendd 이름이다. 저작권·라이선스는 보존한다.

분할하는 content/code-ui/mono의 core와 extended는 같은 CSS family 안에 선언하며 fallback은 그 뒤에 둔다.
ASCII와 흔한 구두점만으로는 extended를 요청하지 않는다. extended의 core
보조 글리프는 조합·커닝에 필요하며 정확한 cmap에서 unicode-range를 만든다.
새로 생성하는 sans core에는 결합 문자를 **인코딩하지 않는다**. Fira는 원래 cmap과 경계를 보존하는 예외다. 그러면 브라우저가 악센트 글자를
core의 기본 글자와 결합 문자로 분해해 원본과 다른 픽셀을 만드는 일을 피한다.

서브셋을 첫 페인트에 쓸 수 있으면 사용한다. 느린 연결에서는 `font-display: optional`로 해당 방문의 대체 글꼴을 유지해 이미 보이는 글의 줄바꿈과 버튼 위치를 보존한다.
UI 폰트의 분할, wght 축 축소 등 픽셀이 달라지는 최적화는 기본값에서 제외한다.
[검증 결과](../../../docs/font-optimization/verification.json)에서 파일별 측정값을 확인한다.

UI는 커닝 보존을 위해, Home/notes/serif는 홈에서 항상 양쪽 조각이 필요하고
재방문 처리 비용이 증가해 단일 파일을 사용한다. 상세 시간 측정은
[로딩 시간 집계](../../../docs/font-optimization/timing-final-summary.json)를 참고한다.

`generated.ts`는 사용 가능한 core URL 목록이다. 실제 preload 정책은
`FontPreloads`가 결정한다. 비홈은 측정에서 FCP 지연이 관측되어 CSS 발견
경로를 유지하며, 홈만 필요한 6개 파일을 preload한다.
