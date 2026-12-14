# Velog Editor Plus

![Velog Editor Plus 배너](chrome-store-assets/marquee-promo.png)

![벨로그 편집 화면과 미리보기](chrome-store-assets/01-editor.png)

![HTML 태그 표시와 숨김 비교](chrome-store-assets/02-clean-view.png)

![밑줄, 글자색, 형광펜 설정](chrome-store-assets/03-colors.png)

![표 생성기와 보조 스니펫](chrome-store-assets/04-table-snippets.png)

![플로팅 툴바, 단축키, 설정 팝업](chrome-store-assets/05-shortcuts-settings.png)

![본문 가운데에 정렬한 사진과 사진 안의 편집 버튼](chrome-store-assets/06-image-editing.png)

예제 사진: NASA의 [The Blue Marble](https://science.nasa.gov/resource/the-blue-marble/).

## 주요 기능

- **밑줄 (`⌘ Command + U` / `Ctrl + U`)**: 벨로그 출간 후에도 제거되지 않는 `border` 기반 밑줄 스타일 6종 및 사용자 지정 색상 지원
- **글자색 (`⌥ Option + C` / `Alt + C`)**: 프리셋 6종 및 사용자 지정 색상(`#hex`) 적용 (동일 색상 재적용 시 해제)
- **형광펜 (`⌥ Option + H` / `Alt + H`)**: 파스텔 배경 프리셋 6종 및 사용자 지정 배경색 적용
- **HTML 태그 숨김 / 보임 (`⌥ Option + V` / `Alt + V`)**: 에디터 내 `<span style="...">` 등 HTML 태그를 화면에서 숨기고 실제 서식만 표시 (원본 태그 보기와 전환 가능)
- **드래그 플로팅 툴바**: 텍스트 선택 시 상단에 빠른 서식 및 색상 변경 바 표시
- **이미지 편집**: 본문 사진 안의 편집 버튼으로 너비, 비율, 설명을 조절
- **표 생성기 & 보조 스니펫**: 마우스 격자(`7 x 6`) 표 생성, 줄바꿈 여백(`<br/>`, `⌥ Option + ↩ Return` / `Alt + Enter`), 체크리스트, 코드 블록, Shields.io 뱃지, KaTeX 수식 삽입
- **실시간 글자 수 표시**: 본문 전체 글자 수 및 공백 제외 글자 수 표시

## 단축키

| 기능 | macOS | Windows |
| --- | --- | --- |
| 굵게 | `⌘ Command + B` | `Ctrl + B` |
| 기울임 | `⌘ Command + I` | `Ctrl + I` |
| 밑줄 | `⌘ Command + U` | `Ctrl + U` |
| 취소선 | `⌘ Command + ⇧ Shift + X` | `Ctrl + Shift + X` |
| 인라인 코드 | `⌘ Command + ⇧ Shift + K` | `Ctrl + Shift + K` |
| 링크 삽입·수정 | `⌘ Command + K` | `Ctrl + K` |
| 소제목 H2·H3·H4 | `⌃ Control + ⌥ Option + [2, 3, 4]` | `Alt + Shift + [2, 3, 4]` |
| 최근 글자색 적용 | `⌥ Option + C` | `Alt + C` |
| 최근 형광펜 적용 | `⌥ Option + H` | `Alt + H` |
| HTML 태그 숨김 / 보임 전환 | `⌥ Option + V` | `Alt + V` |
| 빈 줄 여백 (`<br/>`) 삽입 | `⌥ Option + ↩ Return` | `Alt + Enter` |

본문에서 글자를 선택하고 글자 서식 단축키를 누르면 서식이 적용됩니다. 같은 단축키를 다시 누르면 해제됩니다.
링크 단축키는 선택한 글자로 마크다운 링크를 만들고 URL을 선택합니다. 빈 줄로 구분된 여러 문단을 선택하면 문단마다 링크가 생기고, 주소를 한 번 입력해 모두 적용할 수 있습니다. 기존 링크 안에서 누르면 주소만 선택되므로 바로 새 주소를 입력할 수 있습니다.
소제목 단축키는 `2`, `3`, `4` 중 하나를 눌러 각각 H2, H3, H4로 바꿉니다. 같은 단계를 다시 누르면 일반 문단으로 돌아갑니다. 코드 블록 안과 시작·종료 줄에서는 동작하지 않습니다.

## 이미지 편집

1. 태그 숨김 모드에서 본문 가운데에 놓인 사진 오른쪽 위의 **이미지 편집** 버튼을 누릅니다. macOS에서는 `⌥ Option + V`, Windows에서는 `Alt + V`로 원본 태그를 볼 수 있습니다.
2. **사진 너비**에서 본문 너비의 **25%**, **50%**, **75%**를 고르거나 **자동**으로 되돌립니다. **사진 비율**에서 **1:1**, **1:2**, **2:1** 등을 고르거나 직접 입력하고, **원본**을 눌러 원래 비율로 돌아갈 수 있습니다.
3. **사진 설명**에 문구를 입력하고 **적용**을 누릅니다. 이미지 주소는 유지하고 표시 설정만 태그에 저장합니다. 확장 프로그램을 사용하는 화면에서 비율과 작은 가운데 설명을 볼 수 있습니다. 벨로그 기본 게시 화면에서는 원본 비율과 기본 설명 서식으로 표시됩니다.
