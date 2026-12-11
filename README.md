# Velog Editor Plus

![Velog Editor Plus 배너](chrome-store-assets/marquee-promo.png)

![벨로그 편집 화면과 미리보기](chrome-store-assets/01-editor.png)

![HTML 태그 표시와 숨김 비교](chrome-store-assets/02-clean-view.png)

![밑줄, 글자색, 형광펜 설정](chrome-store-assets/03-colors.png)

![표 생성기와 보조 스니펫](chrome-store-assets/04-table-snippets.png)

![플로팅 툴바, 단축키, 설정 팝업](chrome-store-assets/05-shortcuts-settings.png)

![본문 사진 옆의 편집 아이콘과 원본 링크](chrome-store-assets/06-image-editing.png)

예제 사진: NASA의 [The Blue Marble](https://science.nasa.gov/resource/the-blue-marble/).

## 주요 기능

- **밑줄 (`Ctrl + U`)**: 벨로그 출간 후에도 제거되지 않는 `border` 기반 밑줄 스타일 6종 및 사용자 지정 색상 지원
- **글자색 (`Alt + C`)**: 프리셋 6종 및 사용자 지정 색상(`#hex`) 적용 (동일 색상 재적용 시 해제)
- **형광펜 (`Alt + H`)**: 파스텔 배경 프리셋 6종 및 사용자 지정 배경색 적용
- **HTML 태그 숨김 / 보임 (`Alt + V`)**: 에디터 내 `<span style="...">` 등 HTML 태그를 화면에서 숨기고 실제 서식만 표시 (원본 태그 보기와 전환 가능)
- **드래그 플로팅 툴바**: 텍스트 선택 시 상단에 빠른 서식 및 색상 변경 바 표시
- **이미지 편집**: 본문 사진 옆의 편집 아이콘으로 비율과 설명을 조절
- **표 생성기 & 보조 스니펫**: 마우스 격자(`7 x 6`) 표 생성, 줄바꿈 여백(`<br/>`, `Alt + Enter`), 체크리스트, 코드 블록, Shields.io 뱃지, KaTeX 수식 삽입
- **실시간 글자 수 표시**: 본문 전체 글자 수 및 공백 제외 글자 수 표시

## 단축키

| 기능                       | 단축키        |
| :------------------------- | :------------ |
| 밑줄 적용                  | `Ctrl + U`    |
| 최근 글자색 적용           | `Alt + C`     |
| 최근 형광펜 적용           | `Alt + H`     |
| HTML 태그 숨김 / 보임 전환 | `Alt + V`     |
| 빈 줄 여백 (`<br/>`) 삽입  | `Alt + Enter` |

## 이미지 편집

1. 태그 숨김 모드에서 본문 사진 옆의 **이미지 편집** 아이콘을 누릅니다. 바로 옆의 `![]()`는 해당 사진의 원본을 새 탭으로 열고, `Alt + V`는 원본 태그를 표시합니다.
2. **사진 비율** 버튼에서 **1:1**, **1:2**, **2:1** 등을 고르거나 비율을 직접 입력합니다. **원본** 버튼을 누르면 원래 비율로 돌아갑니다.
3. **사진 설명**에 문구를 입력하고 **적용**을 누릅니다. 이미지 주소는 유지하고 표시 설정만 태그에 저장합니다. 확장 프로그램을 사용하는 화면에서 비율과 작은 가운데 설명을 볼 수 있습니다. 벨로그 기본 게시 화면에서는 원본 비율과 기본 설명 서식으로 표시됩니다.
