# Travel Atlas 지도 자료

도시 지도는 © [OpenStreetMap 참여자](https://www.openstreetmap.org/copyright)의 데이터로 만들었습니다. 타일 제공자는 [OpenFreeMap](https://openfreemap.org/)이며 스키마는 [OpenMapTiles](https://openmaptiles.org/)입니다. 도로·수역·교차로를 추출한 데이터와 지도 제어 텍스처는 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)으로 제공합니다.

## 데이터 받기

아래 링크에서 지면과 차선 텍스처를 직접 받을 수 있습니다. 지면에는 수역 폴리곤의 해안 경계, 하천, 건물 및 도로 위의 조명을 구웠습니다. 차선 텍스처의 R은 도로 강도, G는 허브에서 도로를 따른 최단거리입니다. B에는 점 사이에서 선이 자라는 순서에 도로 강도를 곱해 저장합니다. 렌더러에서 B를 R로 나누면 축소된 텍스처에서도 도로 가장자리가 중심보다 먼저 채워지는 현상을 줄일 수 있습니다. 바르셀로나의 [발광 경로 그래프](barcelona-wave.json)는 WGS84 경도·위도·도착 비율과 정점 인덱스 쌍을 담고 있습니다.

첫 비행은 카스테욘데라플라나 주변의 실제 지중해 해안에서 시작합니다. 교차로만 밝히는 검수 모드의 출발 허브는 도로 정점을 공유하는 교차점(서경 0.0517452°, 북위 39.9857686°)입니다. [출발 지면](opening.webp), [광역 해안](opening-region.webp), [교차로를 따라 분기하는 발광 그래프](opening-wave.json)도 위와 같은 ODbL 1.0 조건으로 배포합니다. 앱은 화면에 출발 도시 이름을 표시하지 않습니다.

[첫 비행의 지표 파동용 도로 지도](opening-current.webp)도 같은 ODbL 1.0 조건으로 제공합니다. 파동의 발원지는 카스테욘 동쪽 교차로(서경 0.0205135°, 북위 39.9991009°)입니다. 시가지(z13), 근교(z11), 지중해 연안(z8)의 도로를 한 장에 담았습니다. R은 도로 강도, G는 도로 강도를 곱한 경로 거리, B는 도로 주변의 잔광과 교차로 강조용 마스크입니다. 각 격자 안에서 세 갈래 이상으로 연결된 실제 정점 중 연결 수가 가장 큰 지점을 골라 밝힙니다. 연결된 길은 교차점에서 도로를 따른 최단거리로 점등합니다. 떨어진 도로망은 발원지와 가장 가까운 자체 정점에 파동이 닿을 때 시작합니다.

| 도시      | 상세 지도              | 광역 지도                     | 차선                         |
| --------- | ---------------------- | ----------------------------- | ---------------------------- |
| Barcelona | [지면](barcelona.webp) | [광역](barcelona-region.webp) | [차선](barcelona-lanes.webp) |
| London    | [지면](london.webp)    | [광역](london-region.webp)    | [차선](london-lanes.webp)    |
| Singapore | [지면](singapore.webp) | [광역](singapore-region.webp) | [차선](singapore-lanes.webp) |
| Tokyo     | [지면](tokyo.webp)     | [광역](tokyo-region.webp)     | [차선](tokyo-lanes.webp)     |
| Osaka     | [지면](osaka.webp)     | [광역](osaka-region.webp)     | [차선](osaka-lanes.webp)     |

OpenFreeMap 배포판은 `20261122_124456_pt`입니다. 각 영역은 XYZ 타일의 4×4 묶음입니다. 아래 시작 타일에서 x와 y를 각각 0~3씩 더해 원본 좌표를 얻습니다. [원본 타일 예시](https://tiles.openfreemap.org/planet/20261122_124456_pt/13/4143/3058.pbf)

| 도시           | 상세 z/x/y   | 광역 z/x/y   |
| -------------- | ------------ | ------------ |
| 첫 비행 출발지 | 13/4093/3100 | 11/1022/773  |
| Barcelona      | 13/4143/3058 | 11/1034/763  |
| London         | 13/4091/2722 | 11/1021/679  |
| Singapore      | 13/6457/4065 | 11/1613/1015 |
| Tokyo          | 13/7274/3224 | 11/1817/804  |
| Osaka          | 13/7177/3252 | 11/1793/812  |

각 상세 지도의 중심 4×4개 z14 타일에서 건물 외곽, 안뜰과 `render_height`를 읽어 지붕과 외벽을 굽습니다. 창의 불빛과 표면 색은 야간 연출입니다. 별도 지중해 연안 지도(8/127/94에서 시작)에는 카스테욘에서 바르셀로나까지의 해안·도로와 NASA VIIRS 조명을 함께 담았습니다.

저장소의 `scripts/travel-atlas/requirements.txt`를 설치한 Python 환경에서 다음 명령으로 재생성할 수 있습니다.

```sh
python scripts/travel-atlas/prepare_map.py opening barcelona london singapore tokyo osaka --cache /tmp/travel-atlas-tiles
python scripts/travel-atlas/prepare_energy.py --city-cache /tmp/travel-atlas-tiles --district-cache /tmp/travel-atlas-tiles/region-11 --coast-cache /tmp/travel-atlas-tiles/region-8
python scripts/travel-atlas/arrival_still.py
```

중간 고도에서는 [유럽](europe-coasts.webp), [일본](japan-coasts.webp), [말레이반도 주변](malaya-coasts.webp)의 해안과 야간 관측 영상을 합성합니다. 세 영역의 시작 XYZ 타일은 각각 5/14/9, 6/54/23, 6/48/30입니다. 저배율 수역은 OpenFreeMap이 배포한 일반화된 해안입니다. 광역 지도의 각 픽셀 중심을 NASA 원본에 투영하고 이웃한 네 픽셀의 밝기를 거리에 따라 보간합니다. 아래 3 km NASA JPEG를 내려받은 뒤 `python scripts/travel-atlas/continental.py BlackMarble_2016_3km.jpg --cache /tmp/travel-atlas-tiles`로 재생성합니다.

## 고고도 지구 영상

NASA Earth Observatory, Suomi NPP VIIRS. 2016년 Suomi NPP VIIRS Black Marble 전 지구 컬러 합성 영상(3 km)을 4096×2048 WebP로 축소했습니다. 도시 지표 조명은 OSM 기반의 연출이며, 광역 영상의 관측 연도는 2016년입니다. [NASA 원본과 제작 정보](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)

## 비행 중 하늘

방위에 따라 돌아가는 [야간 하늘](../blue-hour.webp)은 Poly Haven의 두 CC0 파노라마 상반구를 2048×512로 합성한 결과입니다. 황혼 사진에서는 구름과 수평선의 명암을, 야간 사진에서는 별의 밝은 부분을 사용했습니다. 여객기 형상·도색은 이 페이지에서 직접 생성합니다. [Industrial Sunset 02 (Pure Sky)](https://polyhaven.com/a/industrial_sunset_02_puresky) · [Kloppenheim 02 (Pure Sky)](https://polyhaven.com/a/kloppenheim_02_puresky) · [Poly Haven 라이선스](https://polyhaven.com/license)

FFmpeg와 위의 Python 환경에서 두 2K HDR 원본을 같은 색으로 재생성할 수 있습니다.

```bash
python scripts/travel-atlas/prepare_sky.py industrial_sunset_02_puresky_2k.hdr kloppenheim_02_puresky_2k.hdr public/travel-atlas/blue-hour.webp
```

[C++17 렌더러](../../../scripts/travel-atlas/renderer/clouds.cu)가 512×512×32 크기의 구름을 절차적으로 생성합니다. [순항용 구름](../cloud-shell.webp)은 위에서 본 불투명도와 적분한 달빛·하늘빛을 담은 512×512 영상입니다. [하강용 구름](../cloud-deck.webp)의 128×128×32 표본은 밀도, 달빛과 하늘빛의 혼합값, 지면광을 저장합니다. 두 빛의 값에 밀도를 미리 곱합니다. 보간할 때 다른 높이의 값이 섞이지 않도록 각 층의 테두리에 반대편 한 픽셀을 덧붙인 다음 8열 4행으로 배치합니다. 두 파일 모두 채널당 6비트로 양자화한 뒤 무손실 WebP로 저장합니다.

위 Python 환경과 C++17 컴파일러로 저장소 루트에서 생성하고 검사합니다. NVIDIA GPU와 nvcc가 있는 제작 장비에서는 첫 명령에 `--cuda`를 붙여 구름 생성과 광선 적분을 CUDA 커널로 실행할 수 있습니다. 브라우저에서는 두 결과물만 사용합니다.

```sh
python scripts/travel-atlas/prepare_clouds.py
python scripts/travel-atlas/test_clouds.py
```

## 여행 사진

다섯 도시의 사진은 bendd가 직접 촬영했습니다. 지도 데이터의 라이선스는 여행 사진에 적용되지 않습니다.

원본은 저장소 밖에 보관합니다. 공개할 사진은 로컬에서 얼굴과 번호판 등 식별 정보를 잘라내거나 모자이크로 가린 뒤, 촬영 위치와 기기 정보를 제거한 WebP 사본만 사용합니다. 지도에는 각 사진첩의 처음 네 장을 보여 주고, 사진첩에서는 공개용 사본의 전체 구도를 보여 줍니다.
