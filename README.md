# Velog Editor Plus

![Velog Editor Plus 배너](chrome-store-assets/marquee-promo.png)

![벨로그 편집 화면과 미리보기](chrome-store-assets/01-editor.png)

![HTML 태그 표시와 숨김 비교](chrome-store-assets/02-clean-view.png)

![밑줄, 글자색, 형광펜 설정](chrome-store-assets/03-colors.png)

![표 생성기와 보조 스니펫](chrome-store-assets/04-table-snippets.png)

![플로팅 툴바, 단축키, 설정 팝업](chrome-store-assets/05-shortcuts-settings.png)

## 주요 기능

- **밑줄 (`⌘U` / `Ctrl+U`)**: 벨로그 출간 후에도 제거되지 않는 `border` 기반 밑줄 스타일 6종 및 사용자 지정 색상 지원
- **글자색 (`Alt + C`)**: 프리셋 6종 및 사용자 지정 색상(`#hex`) 적용 (동일 색상 재적용 시 해제)
- **형광펜 (`Alt + H`)**: 파스텔 배경 프리셋 6종 및 사용자 지정 배경색 적용
- **HTML 태그 숨김 / 보임 (`Alt + V`)**: 에디터 내 `<span style="...">` 등 HTML 태그를 화면에서 숨기고 실제 서식만 표시 (원본 태그 보기와 전환 가능)
- **드래그 플로팅 툴바**: 텍스트 선택 시 상단에 빠른 서식 및 색상 변경 바 표시
- **표 생성기 & 보조 스니펫**: 마우스 격자(`7 x 6`) 표 생성, 줄바꿈 여백(`<br/>`, `Alt + Enter`), 체크리스트, 코드 블록, Shields.io 뱃지, KaTeX 수식 삽입
- **실시간 글자 수 표시**: 본문 전체 글자 수 및 공백 제외 글자 수 표시

## 단축키

| 기능 | Mac | Windows |
| --- | --- | --- |
| 굵게 | `⌘B` | `Ctrl+B` |
| 기울임 | `⌘I` | `Ctrl+I` |
| 밑줄 | `⌘U` | `Ctrl+U` |
| 취소선 | `⌘⇧X` | `Ctrl+Shift+X` |
| 인라인 코드 | `⌘⇧K` | `Ctrl+Shift+K` |
| 링크 삽입·수정 | `⌘K` | `Ctrl+K` |
| 현재 줄을 H2·H3·H4로 전환 | `Control+Option+2/3/4` | `Alt+Shift+2/3/4` |
| 최근 글자색 적용 | `Option+C` | `Alt+C` |
| 최근 형광펜 적용 | `Option+H` | `Alt+H` |
| HTML 태그 숨김 / 보임 전환 | `Option+V` | `Alt+V` |
| 빈 줄 여백 (`<br/>`) 삽입 | `Option+Enter` | `Alt+Enter` |

본문에서 글자를 선택하고 글자 서식 단축키를 누르면 서식이 적용됩니다. 같은 단축키를 다시 누르면 해제됩니다.
링크 단축키는 선택한 글자로 마크다운 링크를 만들고 URL을 선택합니다. 빈 줄로 구분된 여러 문단을 선택하면 문단마다 링크가 생기고, 주소를 한 번 입력해 모두 적용할 수 있습니다. 기존 링크 안에서 누르면 주소만 선택되므로 바로 새 주소를 입력할 수 있습니다.
소제목 단축키는 숫자에 해당하는 단계로 현재 줄을 바꿉니다. 같은 단계를 다시 누르면 일반 문단으로 돌아갑니다. 코드 블록 안과 시작·종료 줄에서는 동작하지 않습니다.
