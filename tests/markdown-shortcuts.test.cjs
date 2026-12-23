// 실제 CodeMirror 선택 영역과 마크다운 렌더링으로 단축키 회귀를 검사한다.
// npm install --no-save --package-lock=false playwright@1.56.1 codemirror@5.65.16 markdown-it@14.1.0 esbuild@0.25.12 @codemirror/view@6.44.4 @codemirror/state@6.7.6 @codemirror/commands@6.10.3
// node --test tests/markdown-shortcuts.test.cjs (Google Chrome 필요)
const { after, before, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const md = require('markdown-it')({ html: true });
const cm6Fixture = buildSync({
  bundle: true,
  write: false,
  stdin: {
    resolveDir: __dirname,
    contents: `
      import { EditorView, placeholder, keymap } from '@codemirror/view';
      import { Compartment, Transaction } from '@codemirror/state';
      import { defaultKeymap, history, historyKeymap, isolateHistory, undo } from '@codemirror/commands';
      const historyExtension = new Compartment();
      const view = new EditorView({
        parent: document.querySelector('#editor'),
        extensions: [historyExtension.of(history()), placeholder('본문'), keymap.of([...defaultKeymap, ...historyKeymap])],
      });
      const index = ({ line, ch }) => view.state.doc.line(line + 1).from + ch;
      const position = offset => {
        const row = view.state.doc.lineAt(offset);
        return { line: row.number - 1, ch: offset - row.from };
      };
      window.cm = {
        getValue: () => view.state.doc.toString(),
        setValue(text) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: text },
            annotations: [Transaction.addToHistory.of(false), isolateHistory.of('full')],
          });
        },
        clearHistory() {
          view.dispatch({ effects: historyExtension.reconfigure([]) });
          view.dispatch({ effects: historyExtension.reconfigure(history()) });
        },
        focus: () => view.focus(),
        undo: () => undo(view),
        indexFromPos: index,
        posFromIndex: position,
        getCursor: side => position(view.state.selection.main[side === 'start' ? 'from' : 'to']),
        setCursor: pos => view.dispatch({ selection: { anchor: index(pos) } }),
        setSelection: (anchor, head) => view.dispatch({ selection: { anchor: index(anchor), head: index(head) } }),
      };
    `,
  },
}).outputFiles[0].text;

let browser;
before(async () => {
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => browser?.close());

for (const editorVersion of [5, 6]) {
  for (const platform of ['MacIntel', 'Win32']) {
    describe('CodeMirror ' + editorVersion + ' / ' + platform, () => runShortcuts(platform, editorVersion));
  }
}

function runShortcuts(platform, editorVersion) {
  const mac = platform === 'MacIntel';
  const mod = mac ? 'Meta+' : 'Control+';
  const headingKeys = mac ? 'Control+Alt+Digit' : 'Alt+Shift+Digit';
  const photoUrl = 'https://example.test/velog-photo.png';
  const photo = '![테스트 사진](' + photoUrl + ')';
  let page;
  before(async () => {
    page = await browser.newPage();
    await page.route(photoUrl, route => route.fulfill({
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=', 'base64'),
    }));
    await page.setContent('<div id="toolbar"></div><div id="editor" data-write-editor></div>');
    await page.evaluate(platform => {
      Object.defineProperty(navigator, 'platform', { value: platform });
    }, platform);
    if (editorVersion === 6) {
      await page.addScriptTag({ content: cm6Fixture });
    } else {
      await page.addScriptTag({ path: require.resolve('codemirror') });
      await page.evaluate(() => { window.cm = CodeMirror(document.querySelector('#editor')); });
    }
    for (const file of ['codemirror6.js', 'page-bridge.js', 'content.js']) {
      await page.addScriptTag({ path: path.join(__dirname, '../src', file) });
    }
  });
  after(async () => page?.close());

  async function select(text, start = 0, end = text.length) {
    await page.evaluate(([text, start, end]) => {
      cm.setValue(text);
      cm.focus();
      cm.setSelection(cm.posFromIndex(start), cm.posFromIndex(end));
      cm.clearHistory();
    }, [text, start, end]);
  }

  async function heading(text, line, level = 2) {
    await select(text, 0, 0);
    await page.evaluate(line => cm.setCursor({ line, ch: 0 }), line);
    await page.keyboard.press(headingKeys + level);
    return page.evaluate(() => cm.getValue());
  }

  async function undoLink() {
    // CM6 groups replacing the selected URL with creating the link.
    await page.evaluate(steps => {
      for (let i = 0; i < steps; i++) cm.undo();
    }, editorVersion === 6 ? 1 : 2);
  }

  test('태그 표시 전환과 본문 서식은 문서와 글자 수를 유지한다', async () => {
    const source = '<span style="color: #fa5252;">본문</span>';
    const position = source.indexOf('본문');
    await select(source, position, position + 2);
    await page.locator('.veb-cm-styled-inline').waitFor();
    assert.equal(await page.locator('#veb-stat-chars').textContent(), '2');
    await page.keyboard.press('Alt+v');
    await page.locator('.veb-cm-styled-inline').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => cm.getValue()), source);
    await page.keyboard.press('Alt+v');
    await page.locator('.veb-cm-styled-inline').waitFor();
    assert.equal(await page.evaluate(() => cm.getValue()), source);
  });

  test('숨긴 태그 경계에서 삭제하고 실행 취소해도 서식 태그 쌍이 유지된다', async () => {
    const source = '<span style="color: #fa5252;">본문</span>';
    await select(source, source.length, source.length);
    await page.locator('.veb-cm-styled-inline').waitFor();
    await page.keyboard.press('Backspace');
    assert.equal(await page.evaluate(() => cm.getValue()), source.replace('본문', '본'));
    await page.evaluate(() => cm.undo());
    assert.equal(await page.evaluate(() => cm.getValue()), source);
  });

  test('편집기 밖에서는 형광펜과 빈 줄 단축키를 사용하지 않는다', async () => {
    await select('본문');
    await page.locator('#toolbar').evaluate(toolbar => {
      toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', altKey: true, bubbles: true, cancelable: true }));
      toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true }));
    });
    assert.equal(await page.evaluate(() => cm.getValue()), '본문');
  });

  test('표와 체크리스트를 삽입할 때 뒤 본문을 별도 문단으로 보존한다', async () => {
    await select('뒤 문단', 0, 0);
    await page.locator('#veb-toolbar-group [data-veb-tooltip^="표"]').click();
    await page.locator('.veb-table-cell[data-r="2"][data-c="2"]').dispatchEvent('click');
    let output = await page.evaluate(() => cm.getValue());
    assert.match(output, /\| --- \| --- \|/);
    assert.match(md.render(output), /<\/table>\s*<p>뒤 문단<\/p>/);

    await select('뒤 문단', 0, 0);
    await page.getByRole('button', { name: '보조 스니펫', exact: true }).click();
    await page.locator('[data-snip="todo"]').click();
    output = await page.evaluate(() => cm.getValue());
    assert.match(md.render(output), /☐[\s\S]*☑[\s\S]*<\/ul>\s*<p>뒤 문단<\/p>/);
  });

  test('출간 바가 나타나면 글자 수를 옮기고 빈 줄 아이콘으로 여백을 삽입한다', async () => {
    await select('한 글', 3, 3);
    await page.evaluate(() => {
      const footer = document.createElement('footer');
      footer.innerHTML = '<button type="button">나가기</button><div><button type="button">출간하기</button></div>';
      document.body.append(footer);
    });
    await page.locator('footer > #veb-status-bar').waitFor();
    assert.equal(await page.locator('#veb-stat-chars').textContent(), '3');
    assert.equal(await page.locator('#veb-stat-nospace').textContent(), '2');
    const blankLine = page.getByRole('button', { name: '빈 줄 삽입', exact: true });
    assert.equal((await blankLine.textContent()).trim(), '');
    assert.equal(await blankLine.locator('svg').count(), 1);
    await blankLine.click();
    assert.equal(await page.evaluate(() => cm.getValue()), '한 글<br/>\n');
  });

  test('코드 블록 바로 뒤에 확장 도구를 배치하고 인라인 코드를 버튼으로 삽입한다', async () => {
    await page.locator('#toolbar').evaluate(toolbar => {
      const tools = document.createElement('div');
      tools.innerHTML = '<button type="button" aria-label="코드 블록">&lt;&gt;</button>';
      toolbar.prepend(tools);
    });
    await page.locator('button[aria-label="코드 블록"] + #veb-toolbar-group').waitFor();
    const inlineCode = page.getByRole('button', { name: '인라인 코드', exact: true });
    await select('본문');
    await inlineCode.click();
    assert.equal(await page.evaluate(() => cm.getValue()), '`본문`');
    await select('', 0, 0);
    await inlineCode.click();
    assert.equal(await page.evaluate(() => cm.getValue()), '`코드`');
  });

  test('상단 밑줄과 글자색 버튼으로 KaTeX 서식을 겹쳐 적용하고 해제한다', async () => {
    const toolbar = page.locator('#veb-toolbar-group');
    await select('본문');
    await toolbar.getByRole('button', { name: '밑줄', exact: true }).click();
    assert.equal(await page.evaluate(() => cm.getValue()), '<span>$\\underline{\\text{본문}}$</span>');
    await toolbar.getByRole('button', { name: '글자색', exact: true }).click();
    await page.getByRole('button', { name: '레드', exact: true }).click();
    assert.equal(await page.evaluate(() => cm.getValue()), '<span>$\\textcolor{#fa5252}{\\underline{\\text{본문}}}$</span>');
    await page.keyboard.press(mod + 'u');
    assert.equal(await page.evaluate(() => cm.getValue()), '<span>$\\textcolor{#fa5252}{\\text{본문}}$</span>');
    await page.keyboard.press('Alt+c');
    assert.equal(await page.evaluate(() => cm.getValue()), '본문');
  });

  test('플로팅 툴바 밑줄과 색상표가 선택한 구절에 KaTeX를 적용한다', async () => {
    await select('앞 강조 뒤', 2, 4);
    const floating = page.locator('#veb-floating-bar');
    await floating.getByRole('button', { name: '밑줄', exact: true }).click();
    assert.equal(await page.evaluate(() => cm.getValue()), '앞 <span>$\\underline{\\text{강조}}$</span> 뒤');

    const formatted = await page.evaluate(() => cm.getValue());
    const start = formatted.indexOf('강조');
    await select(formatted, start, start + 2);
    await floating.getByRole('button', { name: '글자색', exact: true }).click();
    await page.getByRole('button', { name: '블루', exact: true }).click();
    assert.equal(await page.evaluate(() => cm.getValue()), '앞 <span>$\\textcolor{#228be6}{\\underline{\\text{강조}}}$</span> 뒤');
    const icons = await page.locator('[data-veb-text-color-ink]').evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('stroke'))
    );
    assert.deepEqual(icons, ['#228be6', '#228be6']);
    await page.locator('#veb-toolbar-group').getByRole('button', { name: '글자색', exact: true }).click();
    await page.getByRole('button', { name: '레드', exact: true }).click();
    assert.equal(await page.evaluate(() => cm.getValue()), '앞 <span>$\\textcolor{#fa5252}{\\underline{\\text{강조}}}$</span> 뒤');
  });

  const red = text => '<span>$\\textcolor{#fa5252}{\\text{' + text + '}}$</span>';
  const underlined = text => '<span>$\\underline{\\text{' + text + '}}$</span>';
  const source = () => page.evaluate(() => cm.getValue());

  test('형광펜을 밑줄과 함께 적용하고 편집 후 배경 폭을 다시 계산한다', async () => {
    await select('한글 A');
    await page.locator('#veb-toolbar-group').getByRole('button', { name: '형광펜', exact: true }).click();
    await page.getByRole('button', { name: '노랑', exact: true }).click();
    const first = await source();
    assert.match(first, /\\textcolor\{#fff3bf\}\{\\rule/);
    assert.match(first, /\\mathllap\{\\textcolor\{#212529\}\{\\text\{한글 A\}/);
    await page.keyboard.press(mod + 'u');
    assert.match(await source(), /\\underline\{\\text\{한글 A\}/);

    const styled = await source();
    const position = styled.indexOf(' A');
    await select(styled, position, position);
    await page.keyboard.insertText(' 강조');
    const edited = await source();
    const width = source => Number(/\\rule\[-0\.20em\]\{([\d.]+)em\}/.exec(source)[1]);
    assert.ok(width(edited) > width(styled));
    assert.match(edited, /한글 강조 A/);
    await page.evaluate(() => cm.undo());
    assert.equal(await source(), styled);
    await page.keyboard.insertText(' 강조');
    await page.keyboard.press('Backspace');
    assert.ok(width(await source()) < width(edited));
  });

  test('긴 형광펜 선택을 공백에서 나누고 한 번 더 누르면 원래 본문으로 돌린다', async () => {
    const text = '긴 문장은 모바일에서도 같은 문단에서 자연스럽게 줄을 바꿀 수 있어야 한다';
    await select(text);
    const floating = page.locator('#veb-floating-bar');
    await floating.getByRole('button', { name: '형광펜', exact: true }).click();
    await page.getByRole('button', { name: '노랑', exact: true }).click();
    const styled = await source();
    assert.ok([...styled.matchAll(/<\/span> <span>\$/g)].length >= 2);
    assert.equal(await page.locator('#veb-stat-chars').textContent(), String(text.length));
    await page.keyboard.press('Alt+h');
    assert.equal(await source(), text);
  });

  test('붙여 넣은 형광펜 구문을 가리고 원문과 일반 수식은 보존한다', async () => {
    const formula = '$\\textcolor{#fff3bf}{\\rule[-0.20em]{5.4em}{1.10em}}\\mathllap{\\textcolor{#212529}{\\text{중요한 부분}}}$';
    const text = formula + ' 공식 $x^2$';
    const position = text.indexOf(' 부분');
    await select(text, position, position);
    const mark = page.locator('.veb-cm-styled-inline');
    assert.equal(await mark.textContent(), '중요한 부분');
    assert.equal(await mark.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(255, 243, 191)');
    assert.equal(await page.locator('#veb-stat-chars').textContent(), '15');
    assert.match(await page.locator('#editor').textContent(), /공식 \$x\^2\$/);
    await page.keyboard.press('Alt+v');
    await mark.waitFor({ state: 'detached' });
    assert.equal(await source(), text);
    await page.keyboard.press('Alt+v');
    await mark.waitFor();
    await page.keyboard.insertText(' 내용');
    assert.equal(await mark.textContent(), '중요한 내용 부분');
    assert.match(await source(), /^\$.*중요한 내용 부분\}\}\}\$ 공식 \$x\^2\$$/);
  });

  test('발행용 색과 밑줄을 한 수식에 적용하고 각각 해제한다', async () => {
    await select('한글 문장');
    await page.keyboard.press('Alt+c');
    assert.equal(await source(), red('한글 문장'));
    await page.keyboard.press(mod + 'u');
    assert.equal(await source(), '<span>$\\textcolor{#fa5252}{\\underline{\\text{한글 문장}}}$</span>');
    assert.equal(await page.locator('.veb-cm-styled-inline').textContent(), '한글 문장');
    assert.equal(await page.locator('#veb-stat-chars').textContent(), '5');
    await page.keyboard.press('Alt+c');
    assert.equal(await source(), underlined('한글 문장'));
    await page.keyboard.press(mod + 'u');
    assert.equal(await source(), '한글 문장');
  });

  test('기존 HTML 글자색을 재적용하고 선택한 일부에만 밑줄을 넣는다', async () => {
    const legacy = '<span style="color: #fa5252;">앞가운데뒤</span>';
    const firstLetter = legacy.indexOf('앞');
    await select(legacy, firstLetter, firstLetter + 5);
    await page.keyboard.press('Alt+c');
    assert.equal(await source(), red('앞가운데뒤'));
    const middle = red('앞가운데뒤').indexOf('가운데');
    await select(red('앞가운데뒤'), middle, middle + 3);
    await page.keyboard.press(mod + 'u');
    assert.equal(await source(), red('앞') + '<span>$\\textcolor{#fa5252}{\\underline{\\text{가운데}}}$</span>' + red('뒤'));
  });

  test('수식 서식은 문단, 목록, 링크, 기존 수식과 코드 구조를 보존한다', async () => {
    const code = '`줄 안 코드`\n\n```js\nconst a = 1;\n```';
    const equation = '$$\na^2\n\nb^2\n$$';
    await select('## 제목\n\n> - [ ] 항목\n> - [링크](https://example.test) $x^2$ ' + code + '\n\n' + equation + '\n\n**본문**');
    await page.keyboard.press('Alt+c');
    assert.equal(await source(), '## ' + red('제목') + '\n\n> - [ ] ' + red('항목') +
      '\n> - [' + red('링크') + '](https://example.test) $x^2$ ' + code + '\n\n' + equation + '\n\n**' + red('본문') + '**');
  });

  test('수식 특수문자를 입력하고 태그 숨김 상태에서 삭제·실행 취소한다', async () => {
    await select('문장 100%');
    await page.keyboard.press('Alt+c');
    assert.equal(await source(), red('문장 100\\%'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Backspace');
    assert.equal(await source(), red('문장 100'));
    await page.evaluate(() => cm.undo());
    assert.equal(await source(), red('문장 100\\%'));
    await page.keyboard.press('Alt+v');
    await page.locator('.veb-cm-styled-inline').waitFor({ state: 'detached' });
    assert.equal(await source(), red('문장 100\\%'));
    await page.keyboard.press('Alt+v');
  });

  test('서식 구절에 입력한 중괄호와 줄바꿈을 유효한 수식으로 유지한다', async () => {
    const input = red('앞뒤');
    const position = input.indexOf('뒤');
    await select(input, position, position);
    await page.keyboard.insertText('{');
    assert.equal(await source(), red('앞\\{뒤'));
    await page.keyboard.press('Enter');
    assert.equal(await source(), red('앞\\{') + '\n' + red('뒤'));
  });

  for (const block of [
    '- ```js\n  code\n  ```',
    '> ~~~\n> code\n> ~~~',
    '1. > ````js\n   > ```\n   > ````',
    '> - ~~~\n>   code\n>   ~~~~',
    '- 항목\n  ```\n  code\n  ```',
    '~~~js\n<!--\n~~~',
    '<!--\n~~~\n-->',
  ]) {
    test('코드·주석 보호 및 직후 문단 전환: ' + block.split('\n')[0], async () => {
      const source = block + '\n\n본문';
      const lines = block.split('\n');
      for (let i = block.startsWith('- 항목') ? 1 : 0; i < lines.length; i++) {
        assert.equal(await heading(source, i), source);
      }
      const result = await heading(source, lines.length + 1);
      assert.equal(result, block + '\n\n## 본문');
      assert.match(md.render(result), /<h2>본문<\/h2>/);
    });
  }

  test('목록과 인용문이 끝나면 닫히지 않은 코드 블록도 끝난다', async () => {
    for (const block of ['- ~~~\n  code', '> ```\n> code']) {
      assert.equal(await heading(block + '\n본문', 2), block + '\n## 본문');
    }
  });

  test('소제목 해제 시 닫는 기호만 제거하고 본문의 #을 보존한다', async () => {
    assert.equal(await heading('## 제목 ##', 0), '제목');
    assert.equal(await heading('  ## C# ###  ', 0), '  C#');
    assert.equal(await heading('## 제목##', 0), '제목##');
    assert.equal(await heading('## 제목 \\#', 0), '제목 \\#');
    assert.equal(await heading('## 제목 ##', 0, 3), '### 제목 ##');
  });

  test('소제목 바로 뒤의 가로선이 밑줄형 소제목으로 바뀌지 않는다', async () => {
    const source = '## 제목 ##\n---\n\n본문';
    const result = await heading(source, 0);
    assert.equal(result, '제목\n\n---\n\n본문');
    assert.equal(md.render(result), '<p>제목</p>\n<hr>\n<p>본문</p>\n');
    await page.evaluate(() => cm.undo());
    assert.equal(await page.evaluate(() => cm.getValue()), source);
    assert.equal(await heading('> ## 제목\n> ---', 0), '> 제목\n>\n> ---');
    assert.equal(await heading('- ## 제목\n  ---', 0), '- 제목\n\n  ---');
    assert.equal(await heading('## 제목\n\n---', 0), '제목\n\n---');
    assert.equal(await heading('## 제목\n***', 0), '제목\n***');
  });

  test('HTML 원문 블록에서 소제목 단축키를 막고 블록 뒤 문단은 편집한다', async () => {
    for (const block of [
      '<pre>\nconst n = 1;\n~~~\n</pre>',
      '> <PRE class="example">\n> ~~~\n> </PRE>',
      '- <textarea>\n  ~~~\n  </textarea>',
      '<pre>예시</pre>',
    ]) {
      const source = block + '\n본문';
      const lineCount = block.split('\n').length;
      for (let line = 0; line < lineCount; line++) {
        assert.equal(await heading(source, line), source);
      }
      const result = await heading(source, lineCount);
      assert.equal(result, block + '\n## 본문');
      assert.match(md.render(result), /<h2>본문<\/h2>/);
    }
  });

  test('밑줄형 소제목 해제 시 제목과 밑줄이 있던 줄을 같은 단축키로 처리한다', async () => {
    const source = '제목\n---\n\n뒤 문장';
    assert.equal(await heading(source, 0), '제목\n\n뒤 문장');
    const removed = await heading(source, 1);
    assert.equal(removed, '제목\n\n뒤 문장');
    assert.equal(md.render(removed), '<p>제목</p>\n<p>뒤 문장</p>\n');
    await page.evaluate(() => cm.undo());
    assert.equal(await page.evaluate(() => cm.getValue()), source);
    assert.equal(await heading('제목\n-\n뒤 문장', 1), '제목\n\n뒤 문장');
    assert.equal(await heading('> - 제목\n>   ---', 1), '> - 제목');
    const quote = await heading('> 제목\n> ---\n뒤 문장', 0);
    assert.equal(md.render(quote), '<blockquote>\n<p>제목</p>\n</blockquote>\n<p>뒤 문장</p>\n');
    assert.equal(await heading('제목\n\n---', 0), '## 제목\n\n---');
  });

  test('밑줄형 소제목의 수준을 바꾸면 밑줄과 원래 구조를 정리한다', async () => {
    assert.equal(await heading('제목\n===\n\n본문', 0), '## 제목\n\n본문');
    const result = await heading('> - 첫 줄\n>   둘째 줄 #\n>   ---', 1, 3);
    assert.equal(result, '> - ### 첫 줄 둘째 줄 \\#');
    assert.match(md.render(result), /<h3>첫 줄 둘째 줄 #<\/h3>/);
  });

  async function link(text, start, end) {
    await select(text, start, end);
    await page.keyboard.press(mod + 'k');
    await page.keyboard.insertText('https://new.test');
    return page.evaluate(() => cm.getValue());
  }

  test('링크 단축키는 코드와 HTML 주석 안에서 원문과 선택을 유지한다', async () => {
    for (const source of [
      '```js\nconst 예시 = 1;\n```',
      '~~~\n[예시](old)\n~~~',
      '> ~~~\n> [예시](old)\n> ~~~',
      '    [예시](old)',
      '<pre>\n[예시](old)\n</pre>',
      '<!--\n[예시](old)\n-->',
      '앞 <!-- [예시](old) --> 뒤',
    ]) {
      const position = source.indexOf('예시');
      for (const end of [position, position + 2]) {
        await select(source, position, end);
        await page.keyboard.press(mod + 'k');
        assert.equal(await page.evaluate(() => cm.getValue()), source);
        assert.deepEqual(await page.evaluate(() => [
          cm.indexFromPos(cm.getCursor('start')),
          cm.indexFromPos(cm.getCursor('end')),
        ]), [position, end]);
      }
    }
    const example = '~~~\n[예시](old)\n~~~\n<!-- [예시](old) -->';
    const result = await link('앞 문장\n' + example + '\n뒤 문장');
    assert.equal(result, '[앞 문장](https://new.test)\n' + example + '\n[뒤 문장](https://new.test)');
    const nextLink = '<!-- [예시](old) -->\n[본문](old)';
    const labelPosition = nextLink.indexOf('본문');
    assert.equal(await link(nextLink, labelPosition, labelPosition), nextLink.replace('[본문](old)', '[본문](https://new.test)'));
    const blockComment = '<!--\n[예시](old)\n-->';
    const afterComment = blockComment + '\n본문';
    assert.equal(await link(afterComment, afterComment.indexOf('예시')), blockComment + '\n[본문](https://new.test)');
    const inline = '앞 <!-- [그대로](old) --> 뒤';
    assert.equal(await link(inline), '[' + inline + '](https://new.test)');
  });

  test('링크 단축키는 밑줄형 소제목의 제목만 감싸고 밑줄을 보존한다', async () => {
    for (const [delimiter, level] of [['---', 2], ['===', 1], ['-', 2]]) {
      const source = '제목\n' + delimiter + '\n\n본문';
      const result = await link(source);
      assert.equal(result, '[제목](https://new.test)\n' + delimiter + '\n\n[본문](https://new.test)');
      assert.ok(md.render(result).includes('<h' + level + '><a href="https://new.test">제목</a></h' + level + '>'));
      const position = source.indexOf(delimiter);
      await select(source, position, position);
      await page.keyboard.press(mod + 'k');
      assert.equal(await page.evaluate(() => cm.getValue()), source);
    }
    assert.equal(await link('첫 줄\n둘째 줄\n---\n본문'),
      '[첫 줄\n둘째 줄](https://new.test)\n---\n[본문](https://new.test)');
    assert.equal(await link('> - 제목\n>   ---'), '> - [제목](https://new.test)\n>   ---');
    assert.equal(await link('## 제목\n---\n\n본문'),
      '## [제목](https://new.test)\n---\n\n[본문](https://new.test)');
  });

  test('사진이 포함된 선택에서 글자 서식과 링크는 본문에만 적용된다', async () => {
    const source = '앞 문장\n\n' + photo + '\n\n뒤 문장';
    await select(source);
    await page.keyboard.press(mod + 'b');
    assert.equal(await page.evaluate(() => cm.getValue()), '**앞 문장**\n\n' + photo + '\n\n**뒤 문장**');
    await page.keyboard.press(mod + 'b');
    assert.equal(await page.evaluate(() => cm.getValue()), source);
    assert.equal(await link(source), '[앞 문장](https://new.test)\n\n' + photo + '\n\n[뒤 문장](https://new.test)');
    assert.equal(await heading(source, 2), source);
  });

  test('코드 예시의 사진을 건드리지 않고 일반 사진의 너비·비율·설명을 저장한다', async () => {
    const example = '<pre>\n' + photo + '\n</pre>\n\n<!--\n' + photo + '\n-->';
    await select(example + '\n\n' + photo);
    const edit = page.getByRole('button', { name: '이미지 편집 · 테스트 사진' });
    await edit.waitFor();
    assert.equal(await edit.count(), 1);
    await edit.dispatchEvent('click');
    const panel = page.locator('.veb-image-popover');
    await panel.getByRole('button', { name: '50%', exact: true }).click();
    await panel.getByRole('button', { name: '1:2', exact: true }).click();
    await panel.getByRole('textbox', { name: '사진 설명' }).fill('편집한 사진');
    await panel.getByRole('button', { name: '적용', exact: true }).click();
    const result = await page.evaluate(() => cm.getValue());
    assert.ok(result.startsWith(example + '\n\n'));
    assert.ok(result.includes('veb-image-ratio-1-2'));
    assert.ok(result.includes('src="' + photoUrl + '"'));
    assert.ok(result.includes('width="50%"'));
    assert.ok(result.includes('>편집한 사진</p>'));
  });

  test('기존 링크를 포함한 문구를 새 링크로 바꿔도 문법이 노출되지 않는다', async () => {
    const source = '앞 [기존 링크](https://example.com/old) 뒤';
    const result = await link(source);
    assert.equal(result, '[앞 기존 링크 뒤](https://new.test)');
    assert.equal(md.renderInline(result), '<a href="https://new.test">앞 기존 링크 뒤</a>');
    assert.equal(await link('[**첫째**](a_(b))와 [둘째](c "제목")'), '[**첫째**와 둘째](https://new.test)');
    assert.equal(await link(source, 4, 4), '앞 [기존 링크](https://new.test) 뒤');
  });

  test('목록 기호와 빈 줄을 보존하고 한 번의 입력으로 각 항목에 링크를 적용한다', async () => {
    for (const gap of ['\n\n', '\n', '\n  \n']) {
      const result = await link('- 첫 항목' + gap + '- 둘째 항목');
      assert.equal(result, '- [첫 항목](https://new.test)' + gap + '- [둘째 항목](https://new.test)');
      assert.equal(md.render(result).match(/<li>/g).length, 2);
    }
    const nested = await link('> 1. 항목\n> 2. 다음');
    assert.equal(nested, '> 1. [항목](https://new.test)\n> 2. [다음](https://new.test)');
  });

  test('일반 줄바꿈, 문단, 부분 선택 및 실행 취소', async () => {
    const source = '첫 줄\n둘째 줄\n\n마지막';
    assert.equal(await link(source), '[첫 줄\n둘째 줄](https://new.test)\n\n[마지막](https://new.test)');
    await undoLink();
    assert.equal(await page.evaluate(() => cm.getValue()), source);
    assert.equal(await link('- 앞 뒤', 2, 3), '- [앞](https://new.test) 뒤');
  });

  test('인용문과 목록에서 소제목 토글은 컨테이너 기호를 유지한다', async () => {
    assert.equal(await heading('> - ## 제목 ##', 0), '> - 제목');
    assert.equal(await heading('> - 제목', 0), '> - ## 제목');
    assert.equal(await heading('### 제목 ###', 0, 3), '제목');
    await page.evaluate(() => cm.undo());
    assert.equal(await page.evaluate(() => cm.getValue()), '### 제목 ###');
  });

  test('주석과 코드 블록은 서로의 종료 기호를 해석하지 않는다', async () => {
    const text = '<!--\n```js\n\n~~~\n-->\n본문';
    assert.equal(await heading(text, 5), text.replace('본문', '## 본문'));
    assert.equal(await heading('> ~~~\n> <!--\n> ~~~\n본문', 3), '> ~~~\n> <!--\n> ~~~\n## 본문');
  });

  test('여러 블록을 선택해도 체크박스·소제목·코드의 구조가 유지된다', async () => {
    const source = '## 제목 ##\n\n- [x] 첫째\n- [ ] 둘째\n\n~~~\ncode\n~~~';
    const expected = '## [제목](https://new.test) ##\n\n- [x] [첫째](https://new.test)\n- [ ] [둘째](https://new.test)\n\n~~~\ncode\n~~~';
    assert.equal(await link(source), expected);
    await undoLink();
    assert.equal(await page.evaluate(() => cm.getValue()), source);
  });

  test('기존 링크의 한쪽 경계만 걸치면 문법을 분리하지 않는다', async () => {
    const source = '앞 [기존](old) 뒤';
    for (const [start, end] of [[0, 4], [4, source.length]]) {
      await select(source, start, end);
      await page.keyboard.press(mod + 'k');
      assert.equal(await page.evaluate(() => cm.getValue()), source);
    }
  });

  test('코드와 이미지에 포함된 대괄호는 기존 링크로 해석하지 않는다', async () => {
    const source = '앞 `[예시](code)` ![그림](image.png) 뒤';
    assert.equal(await link(source), '[' + source + '](https://new.test)');
  });

  test('여러 기울임 구간은 전체 토글 후에도 별표가 드러나지 않는다', async () => {
    const source = '*앞* + *뒤*';
    await select(source);
    await page.keyboard.press(mod + 'i');
    const result = await page.evaluate(() => cm.getValue());
    assert.equal(md.renderInline(result), '<em><em>앞</em> + <em>뒤</em></em>');
    await page.keyboard.press(mod + 'i');
    assert.equal(await page.evaluate(() => cm.getValue()), source);
  });
}
