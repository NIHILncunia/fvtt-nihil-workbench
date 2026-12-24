# 컨펜디움 팩 관리

니힐 워크벤치는 컴펜디움을 제공하지 않습니다. `module.json`의 `packs`와 `packFolders`는 비워 둡니다.

- 컴펜디움 콘텐츠는 NCOC Rule Data 모듈(`ncoc-rule-data`)에서만 관리하고 갱신합니다(2026-12-25 결정).
- 베이스 액터 90개를 담던 `common-monsters`(BaseActor) 팩과 `NCM` 폴더는 2026-12-25에 제거했습니다.
- `common-feats`, `common-items`는 모듈에 등록하지 않은 옛 데이터베이스이며 보존만 합니다.
- `data/common-monster-templates.json`은 컴펜디움이 아니라 콘텐츠 제작 API의 일반·엘리트·보스 프리셋이 쓰는 HP 표입니다.
