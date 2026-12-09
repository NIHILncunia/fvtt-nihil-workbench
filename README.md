# Nihil Workbench

Foundry VTT용 개인 콘텐츠 모듈입니다. 모듈 ID는 `nihil-compendium-module`입니다.

- 아이템 워크벤치, 액터 워크벤치, 효과·권한·컴펜디움 편집, 콘텐츠 제작 API(`game.modules.get('nihil-compendium-module').api`)
- 지원 조합은 Foundry 13.351 · D&D5e 5.2.4와 Foundry 14.370 · D&D5e 6.1.1입니다.

## HP 비밀 변경

v13 `nihil-secret-hp` 0.2.0을 옮긴 기능입니다. GM이 플레이어 소유자가 없는 액터(적·NPC)의 HP를 액터 시트나 히트 포인트 창에서 직접 고치거나, 어떤 방법으로든 최대 HP를 바꾸면 비밀 변경이 됩니다.

- Health Monitor 채팅 메시지(설치돼 있을 때), 토큰 위에 떠오르는 HP 숫자, 집중 내성 요구, `dnd5e.damageActor`·`dnd5e.healActor` 훅을 건너뜁니다(dnd5e의 `isRest` 옵션).
- Bloodied 상태는 그대로 붙고 떨어지지만 떠오르는 글자는 띄우지 않습니다.
- 현재 HP는 최대 HP를 따라 오르지 않습니다. 새 최대가 현재 HP보다 작으면 현재 HP를 새 최대로 낮춥니다.
- 공격 자동화, 매크로, 토큰 HUD처럼 시트를 거치지 않는 현재 HP 변경과 PC의 변경은 평소대로 기록됩니다. HP 막대, Health Estimate, Bloodied 아이콘은 값이 바뀌었으므로 함께 바뀝니다.
- 설정 `HP 비밀 변경`(월드, 기본 켜짐)을 끄면 아무것도 하지 않습니다.
- Foundry 13에서 옛 `nihil-secret-hp`가 켜져 있으면 옛 모듈이 비밀 HP를 맡습니다.

## 나레이션 피트

몬스터마다 상황별 나레이션을 `(묘사) 상황` 이름의 피트로 만들어 두고, 시트에서 그 피트를 클릭하면 아이템 카드 대신 피트 본문이 나레이션 블록으로 채팅에 올라갑니다.

- 굴림 공개 설정과 상관없이 모두에게 보입니다. 말한 이는 그 몬스터입니다.
- 본문 HTML(굵게, 기울임, 링크, 인라인 굴림)을 그대로 씁니다. 문단은 채팅에서 지워지지 않도록 div로 바꿉니다.
- 블록 모양은 인라인 스타일이라 채팅 로그 내보내기에도 그대로 남습니다.
- 영문 SBI에서는 `(Narration) Entrance`처럼 영문 이름으로 넣고 LOCALIZATION에서 `(묘사) 등장`과 한글 본문으로 바꿉니다.
- dnd5e의 `dnd5e.preDisplayCard` 훅을 씁니다(활동이 없는 피트를 쓸 때 부르는 카드).
- 투지·의지 GM 카드(보이는 모습·버팀·무너짐·꺾임·폭주·붕괴·페이즈 전환·각성)는 그 상황 이름의 `(묘사)` 피트(예: `(묘사) 투지 흔들림`, `(묘사) 폭주`)가 있으면 「나레이션」 공개 단추를 답니다. 보이는 모습 카드는 피트가 없으면 종류별 기본 묘사를 참고로 보여 줍니다.

## 캐릭터 자원 관리

v13 `luxterra-resource-manager` 1.1.1의 자원 관리 기능만 옮겼습니다. 앙그라·위그드라실 피해 타입과 Dice So Nice 색상은 이 모듈에 없습니다.

- 사이드바 설정 탭의 `자원 관리` 단추, 워크벤치 실행기의 `캐릭터 자원 관리 열기`, `api.openResourceManager()`로 GM 전용 관리 창을 엽니다.
- 자원 생성(자원명, 최대치, 0부터 시작 여부), 자원별 PC 현황(개별·일괄 증감, 직접 입력, 설정 저장, 비활성화), 관리 대상 PC 선택.
- 모든 활성 자원은 기존 PC와 새 PC에 자동으로 붙습니다. 자원값은 GM만 바꿀 수 있습니다.
- 플레이어는 자기 캐릭터 시트 머리 메뉴의 `이 액터의 자원 확인`으로 읽기 전용 현황을 봅니다.
- 저장: 월드 설정 `nihil-compendium-module.resourceDefinitions`·`managedActorUuids`, Actor flag `flags.nihil-compendium-module.resources`.
- 이관: 옛 `luxterra-resource-manager`를 끈 뒤 활성 GM이 월드를 열 때 한 번, 옛 월드 설정과 Actor flag에서 이 모듈에 없는 정의·관리 대상·값만 복사합니다. 옛 자료는 보존합니다.
- Foundry 13에서 옛 `luxterra-resource-manager`가 켜져 있으면 옛 모듈의 자원 관리 창을 사용합니다.

## 몬스터 간이 복제

NPC를 복제할 때 바로 만들지 않고 설정 창을 띄운 뒤, 확인을 누르면 설정을 적용한 복제본을 만듭니다. 원본은 바뀌지 않습니다.

- 진입: 액터 목록 우클릭 `간이 복제`(복제본 시트를 엶), 액터 워크벤치의 `액터 복제` 단추(NPC일 때, 복제본을 워크벤치에서 선택), `api.openQuickClone(actorOrId)`.
- 창: 이름, CR, 등급(일반·엘리트·보스), 성향(파워형·균형형·탱커형), 크기, 유형, 능력치 6개, 자동 계산 미리 보기, 직접 보정(체력·AC·명중·피해·DC ±N).
- 체력: CR별 기준표의 체력 범위를 등급 구간(일반 아래 1/3, 엘리트 가운데, 보스 위 1/3)으로 잘라 그 안에서 굴리고, 성향 배수(파워형 ×0.85, 탱커형 ×1.15)를 곱한 뒤 직접 보정을 더합니다. `다시 굴리기`로 새로 굴립니다. 최대·현재 체력에 같은 값을 넣고, 크기별 히트 다이스(초소형 d4 ~ 초거대형 d20)와 건강 보정으로 평균이 가장 가까운 공식을 역산해 기록합니다(예: `17d8 + 17`).
- AC는 기준표 값 + 보정을 고정값(`flat`)으로 넣습니다. 명중 보정은 무기·주문 공격 보너스에, DC 보정은 `bonuses.spell.dc`(능력 DC 포함)에 더합니다.
- 보스를 고르면 CR을 원래보다 1 올려 제안합니다(CR을 손대지 않았을 때만).
- 수치 설정: 모듈 설정의 `몬스터 간이 복제 수치`(GM)에서 CR별 기준표, 등급 구간(%), 성향 배수를 고치고 `기본값으로 되돌리기`로 되돌립니다. `api.openQuickCloneRulesConfig()`로도 엽니다. 저장: 월드 설정 `nihil-compendium-module.quickCloneRules`.
- 복제본에는 고른 값과 굴림을 `flags.nihil-compendium-module.quickClone`에 남깁니다.

## 채팅 로그 내보내기

- 설정 탭 맨 위에서 `워크벤치`, `자원 관리`, `채팅 로그 내보내기`를 한 그룹으로 표시합니다. 로그 내보내기는 GM 전용입니다.
- `채팅 로그 내보내기` 창에서는 제목, 날짜와 시각 범위, 공개판·귓속말·전투 리플레이, 큰 그림 크기와 파일명을 고릅니다.
- 기본 HTML은 하트 형식 본문에 한국 표준시 시각을 표시하고, 전투 리플레이를 해당 전투 카드에 넣습니다. 채팅 이미지와 리플레이 배경을 파일에 내장합니다.
- 기본 파일 이름은 `제목 날짜.html`입니다. 여러 날이면 `제목 2026-11-27~2026-11-28.html`, 공개판이면 끝에 `공개판`이 붙습니다.
- `api.openChatLogExport()`로 같은 창을 열고, `api.exportChatLog({ start, end, title, publicCopy, includeWhispers, withScenes, withCombats, maxImageSize, filename })`으로 바로 받습니다. 기존 연동에서 장면 지도가 필요하면 `withScenes: true`를 지정합니다.
- ERROR 카드가 없습니다. 메시지는 문서 자료(말한 이·귓속말·굴림)를 먼저 읽고, 읽지 못한 카드는 글자나 시스템 줄로 남깁니다. 피해 적용 카드와 중복 내성 카드는 뺍니다.
- 공개판은 플레이어에게 보이지 않던 메시지(GM에게만 간 귓속말, 블라인드 굴림)를 빼고, 숨긴 전투원은 요약과 리플레이에서 뺍니다. 숨긴 전투원은 공개판이 아니어도 늘 뺍니다.
- 기록:
  - 메시지를 만들 때 말한 장면·화면 위치·말한 토큰 위치, 그 장면에서 보이던 토큰 위치(`tokens`, 숨긴·투명 토큰 제외, 최대 80개)를 `flags.nihil-compendium-module.scene`에 적습니다. created-gallery가 남긴 같은 플래그도 읽습니다.
  - 전투는 활성 GM 한 사람이 기록해 `worlds/<월드>/nihil-chat-log/combat/`에 JSON으로 남깁니다(월드 설정 `전투 기록`, 기본 켜짐). 채팅에는 글을 올리지 않습니다. created-gallery의 「전투 종료」 메시지가 가리키는 기록도 읽고, 같은 전투는 하나로 합칩니다.
- 다운로드 링크를 문서에 붙이지 않고 누릅니다. 붙이면 Foundry 문서 클릭 처리기가 링크를 새 탭으로 엽니다.
- 원본 메시지는 바꾸지 않습니다.

## 설치

Foundry의 모듈 설치 화면에서 사용하는 세대에 맞는 매니페스트 주소를 넣습니다.

- [Foundry 13 매니페스트](https://github.com/NIHILncunia/fvtt-nihil-workbench/releases/latest/download/module-v13.json)
- [Foundry 14 매니페스트](https://github.com/NIHILncunia/fvtt-nihil-workbench/releases/latest/download/module.json)

## 배포

```
pnpm test
pnpm release 0.2.1
```

`pnpm release <판>`은 `module.json`의 판과 다운로드 주소를 바꾸고 시험과 v13 빌드를 거쳐 커밋·태그·푸시합니다. GitHub Actions는 `v*` 태그마다 두 세대의 매니페스트와 ZIP을 같은 릴리스에 올립니다. 로컬에서는 `node tools/build-v13.mjs`로 `dist/v13/`을 만들 수 있습니다.
