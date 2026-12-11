/**
 * Velog Editor Plus - MAIN World CodeMirror 5 Bridge
 * Runs in the page context to directly access `.CodeMirror.CodeMirror`.
 * Includes HTML Tag Hiding (Clean View) using CodeMirror 5's `doc.markText`.
 */
(function () {
  if (window.__VEB_BRIDGE_INITIALIZED__) return;
  window.__VEB_BRIDGE_INITIALIZED__ = true;

  let hookedCm = null;
  let cleanModeEnabled = true;
  let activeMarkers = [];
  let activeFormatPairs = [];
  let imageEditSession = null;

  const styledSpanPattern = /^<span\s+style="([^"]*)"\s*>$/i;

  function getCM() {
    const cmEl = document.querySelector('.CodeMirror');
    if (cmEl && cmEl.CodeMirror) {
      ensureHooked(cmEl.CodeMirror);
      return cmEl.CodeMirror;
    }
    return null;
  }

  function ensureHooked(cm) {
    if (hookedCm === cm) return;
    hookedCm = cm;

    const emitActivity = () => {
      try {
        const state = buildState(cm, false);
        window.dispatchEvent(
          new CustomEvent('veb:cm-activity', {
            detail: JSON.stringify(state),
          })
        );
      } catch (err) {}
    };

    cm.on('cursorActivity', emitActivity);
    cm.on('beforeChange', adjustStyledEdit);

    cm.on('changes', () => {
      if (imageEditSession?.cm === cm) imageEditSession = null;
      try {
        refreshCleanViewMarkers(cm);
        const state = buildState(cm, true);
        window.dispatchEvent(
          new CustomEvent('veb:cm-change', {
            detail: JSON.stringify(state),
          })
        );
      } catch (err) {}
    });

    cm.on('scroll', emitActivity);

    refreshCleanViewMarkers(cm);
    try {
      const state = buildState(cm, true);
      window.dispatchEvent(
        new CustomEvent('veb:cm-change', {
          detail: JSON.stringify(state),
        })
      );
    } catch (e) {}
  }

  function clearAllMarkers() {
    for (let i = 0; i < activeMarkers.length; i++) {
      try {
        activeMarkers[i].clear();
      } catch (e) {}
    }
    activeMarkers = [];
    activeFormatPairs = [];
  }

  function adjustStyledEdit(cm, change) {
    const isUserEdit = ['+delete', 'cut', '+input', 'paste'].includes(change.origin);
    if (cm !== hookedCm || !cleanModeEnabled || !activeFormatPairs.length ||
        !isUserEdit || !change.update) return;

    const doc = cm.getDoc();
    const originalFrom = doc.indexFromPos(change.from);
    const originalTo = doc.indexFromPos(change.to);
    const isDeletion = change.text.length === 1 && change.text[0] === '';
    let from = originalFrom;
    let to = originalTo;
    if (from === to) return;

    const pairs = [];
    for (const pair of activeFormatPairs) {
      const opening = pair.opening.find();
      const closing = pair.closing.find();
      if (!opening || !closing) continue;
      pairs.push({
        opening: { from: doc.indexFromPos(opening.from), to: doc.indexFromPos(opening.to) },
        closing: { from: doc.indexFromPos(closing.from), to: doc.indexFromPos(closing.to) },
      });
    }
    const tags = pairs.flatMap(pair => [pair.opening, pair.closing]);

    // At an atomic tag boundary CodeMirror can delete only the hidden tag.
    // Continue in the same direction to delete one visible character instead.
    if (isDeletion && change.origin === '+delete' && doc.listSelections().length === 1 && !doc.somethingSelected()) {
      const byStart = new Map(tags.map(tag => [tag.from, tag.to]));
      const byEnd = new Map(tags.map(tag => [tag.to, tag.from]));
      let hiddenEnd = from;
      while (hiddenEnd < to && byStart.has(hiddenEnd)) hiddenEnd = byStart.get(hiddenEnd);
      const cursor = doc.indexFromPos(doc.getCursor());
      if (hiddenEnd === to && (cursor === from || cursor === to)) {
        const backward = cursor === to;
        const adjacent = backward ? byEnd : byStart;
        let edge = backward ? from : to;
        while (adjacent.has(edge)) edge = adjacent.get(edge);
        const next = cm.findPosH(doc.posFromIndex(edge), backward ? -1 : 1, backward ? 'codepoint' : 'char', false);
        const index = doc.indexFromPos(next);
        if (index === edge) {
          change.cancel();
          return;
        }
        from = Math.min(from, index);
        to = Math.max(to, index);
      }
    }

    const overlaps = tag => from < tag.to && to > tag.from;
    // Include the full delimiter if an input event touched only part of it.
    for (const tag of tags) {
      if (!overlaps(tag)) continue;
      from = Math.min(from, tag.from);
      to = Math.max(to, tag.to);
    }

    // Pairs are visited inside out, so deleting the last styled text also
    // removes any enclosing layers that would otherwise be left empty.
    let closingTags = '';
    let openingTags = '';
    for (const { opening, closing } of pairs) {
      if (isDeletion && from <= opening.to && to >= closing.from) {
        from = Math.min(from, opening.from);
        to = Math.max(to, closing.to);
      } else if (overlaps(opening) && !overlaps(closing)) {
        // Pairs are ordered from the innermost closing tag out.
        openingTags = doc.getRange(doc.posFromIndex(opening.from), doc.posFromIndex(opening.to)) + openingTags;
      } else if (overlaps(closing) && !overlaps(opening)) {
        closingTags += doc.getRange(doc.posFromIndex(closing.from), doc.posFromIndex(closing.to));
      }
    }
    if (from === originalFrom && to === originalTo && !openingTags && !closingTags) return;
    const text = change.text.slice();
    text[0] = closingTags + text[0];
    text[text.length - 1] += openingTags;
    change.update(doc.posFromIndex(from), doc.posFromIndex(to), text);
  }

  function createBrChipWidget(lineIndex, endCh, cm) {
    const chip = document.createElement('span');
    chip.className = 'veb-cm-br-chip';
    chip.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M19 7v4H5.83l3.58-3.59L8 6l-6 6 6 6 1.41-1.41L5.83 13H21V7h-2z"/></svg><span>빈 줄</span>';
    chip.title = '<br/> 줄바꿈 태그';
    chip.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const doc = cm.getDoc();
      doc.setCursor({ line: lineIndex, ch: endCh });
      cm.focus();
    });
    return chip;
  }

  function scanInlineTags(doc) {
    const lines = new Map();
    const openTags = [];
    const firstLine = doc.firstLine();
    const lastLine = doc.lastLine();
    let blockStart = firstLine;
    let fence = '';
    let fenceStart = firstLine;

    function addTag(tag) {
      const line = tag.from.line;
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(tag);
    }

    function excludeBlock(start, end, paragraphBreak = false) {
      const from = start === firstLine
        ? { line: start, ch: 0 } : { line: start - 1, ch: doc.getLine(start - 1).length };
      const to = end === lastLine
        ? { line: end, ch: doc.getLine(end).length } : { line: end + 1, ch: 0 };
      addTag({ from, to, literal: true, paragraphBreak });
    }

    function scanBlock(endLine) {
      if (endLine < blockStart) return;
      const start = { line: blockStart, ch: 0 };
      const text = doc.getRange(start, { line: endLine, ch: doc.getLine(endLine).length });
      const separatorLength = doc.lineSeparator().length;
      let line = blockStart;
      let lineOffset = 0;
      let lineEnd = doc.getLine(line).length;

      function positionAt(index) {
        while (index > lineEnd) {
          lineOffset = lineEnd + separatorLength;
          lineEnd = lineOffset + doc.getLine(++line).length;
        }
        return { line, ch: index - lineOffset };
      }

      const tokenPattern = /\\[\\<`]|(`+)|<!--[\s\S]*?(?:-->|$)|<\/?([a-z][\w:-]*)(?=[\s/>])(?:[ \t](?:"[^"\r\n]*"|'[^'\r\n]*'|[^"'<>\r\n])*)?\/?>/gi;
      let match;
      while ((match = tokenPattern.exec(text)) !== null) {
        const [token, ticks, rawName] = match;
        const from = positionAt(match.index);
        if (ticks) {
          const closer = new RegExp(`(?<!\`)${ticks}(?!\`)`, 'g');
          closer.lastIndex = tokenPattern.lastIndex;
          if (closer.test(text)) {
            tokenPattern.lastIndex = closer.lastIndex;
            addTag({ from, to: positionAt(closer.lastIndex), literal: true });
          }
          continue;
        }

        const to = positionAt(tokenPattern.lastIndex);
        const name = rawName?.toLowerCase();
        const isBreak = /^<br\s*\/?>$/i.test(token);
        if (!isBreak && (!['span', 'u', 'mark'].includes(name) || token.endsWith('/>'))) {
          addTag({ from, to, literal: true });
          continue;
        }
        const closing = token.startsWith('</');
        const tag = { from, to, name, closing, css: null, pair: null };
        addTag(tag);
        if (isBreak) continue;

        if (closing) {
          const open = openTags[openTags.length - 1];
          if (open && open.name === name) {
            openTags.pop();
            open.pair = tag;
            tag.pair = open;
            // Keep empty tags visible so the author can type between them.
            if (open.css !== null && !doc.getRange(open.to, tag.from).trim()) {
              open.css = null;
            }
            tag.css = open.css;
          }
          continue;
        }

        if (name === 'span') tag.css = styledSpanPattern.exec(token)?.[1] ?? null;
        if (/^<u>$/i.test(token)) tag.css = 'border-width: 0 0 2px 0; border-style: solid';
        if (/^<mark>$/i.test(token)) tag.css = 'background-color: #fff3bf; color: #212529';
        openTags.push(tag);
      }
    }

    for (let line = firstLine; line <= lastLine; line++) {
      const text = doc.getLine(line);
      const delimiter = /^\s*(`{3,}|~{3,})(.*)$/.exec(text);
      const startsFence = delimiter && (delimiter[1][0] === '~' || !delimiter[2].includes('`'));
      if (fence || startsFence) {
        if (!fence) {
          scanBlock(line - 1);
          openTags.length = 0;
          fence = delimiter[1];
          fenceStart = line;
        } else if (delimiter && delimiter[1].startsWith(fence) && !delimiter[2].trim()) {
          excludeBlock(fenceStart, line);
          fence = '';
        }
        blockStart = line + 1;
      } else if (!text.trim()) {
        scanBlock(line - 1);
        excludeBlock(line, line, true);
        blockStart = line + 1;
      }
    }
    if (fence) excludeBlock(fenceStart, lastLine);
    else scanBlock(lastLine);
    return lines;
  }

  function markStyledText(doc, line, from, to, styles) {
    if (from >= to || !styles.length) return;
    activeMarkers.push(doc.markText({ line, ch: from }, { line, ch: to }, {
      css: `${styles.join('; ')}; border-radius: 2px; padding: 0 1px;`,
      className: 'veb-cm-styled-inline',
    }));
  }

  function refreshCleanViewMarkers(cm) {
    if (!cm) return;
    const doc = cm.getDoc();
    if (typeof doc.markText !== 'function') return;

    cm.operation(() => {
      clearAllMarkers();
      if (!cleanModeEnabled) return;

      const tagsByLine = scanInlineTags(doc);
      const styles = [];
      const openingMarkers = new Map();
      for (let line = doc.firstLine(); line <= doc.lastLine(); line++) {
        let start = 0;
        for (const tag of tagsByLine.get(line) || []) {
          const isBreak = tag.name === 'br';
          if (!isBreak && (!tag.pair || tag.css === null)) continue;

          markStyledText(doc, line, start, tag.from.ch, styles);
          const options = isBreak
            ? { replacedWith: createBrChipWidget(line, tag.to.ch, cm) }
            : { collapsed: true };
          const marker = doc.markText(tag.from, tag.to, {
            ...options, atomic: true, inclusiveLeft: false, inclusiveRight: false,
          });
          activeMarkers.push(marker);
          if (!isBreak) {
            if (tag.closing) {
              styles.pop();
              activeFormatPairs.push({ opening: openingMarkers.get(tag.pair), closing: marker });
            } else {
              styles.push(tag.css);
              openingMarkers.set(tag, marker);
            }
          }
          start = tag.to.ch;
        }
        markStyledText(doc, line, start, doc.getLine(line).length, styles);
      }
    });
  }

  function computeDocStats(text) {
    const raw = text || '';
    const withoutCode = raw.replace(/```[\s\S]*?```/g, '');
    const withoutTags = withoutCode
      .replace(/<[^>]+>/g, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#>*_`~-]/g, '');

    const charCount = withoutTags.replace(/\r?\n/g, '').length;
    const charNoSpace = withoutTags.replace(/\s+/g, '').length;

    return {
      charCount,
      charNoSpace,
    };
  }

  function buildState(cm, includeStats) {
    if (!cm) return { ready: false };
    const doc = cm.getDoc();
    const selection = doc.getSelection();
    const cursor = doc.getCursor();
    const selStart = doc.getCursor('start');
    const selEnd = doc.getCursor('end');
    const currentLine = doc.getLine(cursor.line) || '';

    let coords = null;
    if (selection && selection.length > 0) {
      const startCoord = cm.cursorCoords(selStart, 'window');
      const endCoord = cm.cursorCoords(selEnd, 'window');
      coords = {
        left: Math.min(startCoord.left, endCoord.left),
        right: Math.max(startCoord.left, endCoord.left),
        top: Math.min(startCoord.top, endCoord.top),
        bottom: Math.max(startCoord.bottom, endCoord.bottom),
      };
    } else {
      const curCoord = cm.cursorCoords(cursor, 'window');
      coords = {
        left: curCoord.left,
        right: curCoord.left,
        top: curCoord.top,
        bottom: curCoord.bottom,
      };
    }

    const result = {
      ready: true,
      cleanMode: cleanModeEnabled,
      selection,
      hasSelection: selection.length > 0,
      cursor,
      selStart,
      selEnd,
      currentLine,
      lineCount: doc.lineCount(),
      coords,
    };

    if (includeStats) {
      result.stats = computeDocStats(cm.getValue());
    }

    return result;
  }

  function readInlineStyle(css) {
    const style = document.createElement('span').style;
    style.cssText = css;
    const { backgroundColor, color } = style;
    const properties = Array.from(style);
    let kind = '';
    if (backgroundColor && properties.every(name => name === 'background-color' || name === 'color')) {
      kind = 'bg';
    } else if (color && properties.length === 1) {
      kind = 'color';
    } else if (style.borderBottomWidth && style.borderBottomStyle &&
        style.borderTopWidth === '0px' && style.borderRightWidth === '0px' && style.borderLeftWidth === '0px' &&
        properties.every(name => /^border-(?:(?:top|right|bottom|left)-)?(?:width|style|color)$/.test(name))) {
      kind = 'underline';
    }
    const underline = `${style.borderBottomWidth} ${style.borderBottomStyle} ${style.borderBottomColor || 'currentcolor'}`;
    const value = { color, bg: backgroundColor, underline }[kind];
    return { kind, value, explicitColor: Boolean(color && !backgroundColor) };
  }

  function getStyledSpans(doc, tags, start, end) {
    const spans = [];
    for (const tag of tags) {
      if (tag.name !== 'span' || tag.closing || !tag.pair || tag.css === null) continue;
      const from = doc.indexFromPos(tag.from);
      const to = doc.indexFromPos(tag.pair.to);
      if (from >= end || to <= start) continue;
      spans.push({
        from, to, css: tag.css,
        innerFrom: doc.indexFromPos(tag.to),
        innerTo: doc.indexFromPos(tag.pair.from),
        ...readInlineStyle(tag.css),
      });
    }
    return spans;
  }

  function splitSelectionAtTags(doc, tags, spans, start, end) {
    const ranges = [];
    let runStart = 0;
    const addRange = runEnd => {
      const from = Math.max(runStart, start);
      const to = Math.min(runEnd, end);
      if (from < to) ranges.push({ start: from, end: to, runStart, runEnd });
    };
    for (const tag of tags) {
      if (!tag.literal && !tag.pair && tag.name !== 'br') continue;
      const from = doc.indexFromPos(tag.from);
      const to = doc.indexFromPos(tag.to);
      // Existing style spans can already contain a paragraph break.
      if (tag.paragraphBreak && spans.some(span => span.innerFrom <= from && to <= span.innerTo)) continue;
      addRange(from);
      if (from >= end) return ranges;
      runStart = Math.max(runStart, to);
    }
    addRange(end);
    return ranges;
  }

  function wrapStyledText(text, styles) {
    return styles.map(css => `<span style="${css}">`).join('') + text + '</span>'.repeat(styles.length);
  }

  function describeStyleRange(doc, spans, { start, end, runStart, runEnd }, incoming) {
    const partial = start !== runStart || end !== runEnd;
    const layers = [];
    let from = runStart;
    let to = runEnd;
    for (let index = spans.length - 1; index >= 0; index--) {
      const span = spans[index];
      if (span.innerFrom !== from || span.innerTo !== to) continue;
      if (partial && !span.kind) break;
      layers.unshift(span);
      from = span.from;
      to = span.to;
    }
    if (partial && !layers.some(layer => layer.kind === incoming.kind)) layers.length = 0;

    const replaceFrom = layers[0]?.from ?? start;
    const replaceTo = layers[0]?.to ?? end;
    const text = doc.getRange(doc.posFromIndex(start), doc.posFromIndex(end));
    const originalStyles = layers.map(layer => layer.css);
    const before = layers.length && start > runStart
      ? wrapStyledText(doc.getRange(doc.posFromIndex(runStart), doc.posFromIndex(start)), originalStyles) : '';
    const after = layers.length && end < runEnd
      ? wrapStyledText(doc.getRange(doc.posFromIndex(end), doc.posFromIndex(runEnd)), originalStyles) : '';

    const previous = layers.findLast(layer => layer.kind === incoming.kind);
    const sameStyle = previous?.value === incoming.value;
    const styles = layers.filter(layer => layer.kind !== incoming.kind).map(layer => layer.css);
    const enclosingColor = spans.some(span =>
      span.innerFrom <= replaceFrom && span.innerTo >= replaceTo && span.explicitColor
    );
    return { from: replaceFrom, to: replaceTo, before, after, text, styles, sameStyle, enclosingColor };
  }

  function applyStyleSelection(doc, from, to, prefix, kind) {
    const css = styledSpanPattern.exec(prefix)?.[1];
    if (!css) return false;
    const incoming = readInlineStyle(css);
    if (incoming.kind !== kind) return false;

    const start = doc.indexFromPos(from);
    const end = doc.indexFromPos(to);
    const tags = Array.from(scanInlineTags(doc).values()).flat();
    const spans = getStyledSpans(doc, tags, start, end);
    // A single wrapper crossing an existing tag can move that tag's effect.
    // Keep each replacement within a run of text with the same enclosing tags.
    const ranges = splitSelectionAtTags(doc, tags, spans, start, end)
      .map(range => describeStyleRange(doc, spans, range, incoming))
      .filter(range => range.text.trim());
    if (!ranges.length) return true;

    // A mixed selection applies the requested style everywhere. A second
    // application can remove it when every selected run has that style.
    const removeStyle = ranges.every(range => range.sameStyle);
    let selectionStart;
    let selectionEnd;
    let offset = 0;
    const changes = ranges.map(range => {
      const { styles, before, after, text, enclosingColor } = range;
      if (!removeStyle) {
        if (kind === 'bg') {
          styles.unshift(enclosingColor ? `background-color: ${incoming.value};` : css);
        } else {
          styles.push(css);
        }
      }

      const opening = styles.map(style => `<span style="${style}">`).join('');
      const replacement = before + opening + text + '</span>'.repeat(styles.length) + after;
      const textStart = range.from + offset + before.length + opening.length;
      selectionStart ??= textStart;
      selectionEnd = textStart + text.length;
      offset += replacement.length - (range.to - range.from);
      return { from: range.from, to: range.to, replacement };
    });
    for (const change of changes.reverse()) {
      doc.replaceRange(change.replacement, doc.posFromIndex(change.from), doc.posFromIndex(change.to));
    }
    doc.setSelection(doc.posFromIndex(selectionStart), doc.posFromIndex(selectionEnd));
    return true;
  }

  function handleWrapInline(cm, params) {
    const doc = cm.getDoc();
    const prefix = params.prefix || '';
    const suffix = params.suffix || '';
    const placeholder = params.placeholder || '텍스트';
    const styleKind = params.styleKind || '';

    const selStart = doc.getCursor('start');
    const selEnd = doc.getCursor('end');
    const selected = doc.getRange(selStart, selEnd);

    cm.operation(() => {
      if (selected && styleKind && applyStyleSelection(doc, selStart, selEnd, prefix, styleKind)) {
        return;
      }

      const start = doc.indexFromPos(selStart);
      const end = doc.indexFromPos(selEnd);
      let from = start;
      let to = end;
      let text = selected || placeholder;
      let opening = prefix;
      let closing = suffix;

      // An exact wrapper can be selected from either side of its delimiters.
      if (selected && selected.length >= prefix.length + suffix.length &&
          selected.startsWith(prefix) && selected.endsWith(suffix)) {
        text = selected.slice(prefix.length, selected.length - suffix.length);
        opening = closing = '';
      } else if (selStart.ch >= prefix.length) {
        const beforeRange = doc.getRange({ line: selStart.line, ch: selStart.ch - prefix.length }, selStart);
        const afterRange = doc.getRange(selEnd, { line: selEnd.line, ch: selEnd.ch + suffix.length });
        if (beforeRange === prefix && afterRange === suffix) {
          from -= prefix.length;
          to += suffix.length;
          text = selected;
          opening = closing = '';
        }
      }

      doc.replaceRange(opening + text + closing, doc.posFromIndex(from), doc.posFromIndex(to));
      const textStart = from + opening.length;
      doc.setSelection(doc.posFromIndex(textStart), doc.posFromIndex(textStart + text.length));
    });

    refreshCleanViewMarkers(cm);
    cm.focus();
  }

  function handleInsertBlock(cm, params) {
    const doc = cm.getDoc();
    const text = params.text || '';
    const ensureNewLine = params.ensureNewLine !== false;
    const cursorOffsetLine = params.cursorOffsetLine;
    const cursorOffsetCh = params.cursorOffsetCh;

    cm.operation(() => {
      const cursor = doc.getCursor('start');
      const currentLine = doc.getLine(cursor.line) || '';
      const needLeadingNewline =
        ensureNewLine && currentLine.trim().length > 0 && cursor.ch > 0;
      const prefix = needLeadingNewline ? '\n\n' : '';
      const fullInsert = `${prefix}${text}\n`;

      doc.replaceSelection(fullInsert);

      if (typeof cursorOffsetLine === 'number') {
        const targetLine =
          cursor.line + (needLeadingNewline ? 2 : 0) + cursorOffsetLine;
        const lineStr = doc.getLine(targetLine) || '';
        doc.setCursor({
          line: targetLine,
          ch:
            typeof cursorOffsetCh === 'number'
              ? Math.min(cursorOffsetCh, lineStr.length)
              : lineStr.length,
        });
      }
    });

    refreshCleanViewMarkers(cm);
    cm.focus();
  }

  const imageLayoutClass = 'veb-image-layout';
  const maxImagesPerEdit = 4;
  const markdownImage = /^!\[((?:\\.|[^\[\]\\]|\[[^\[\]\\]*\])*)\]\([ \t]*(?:<([^<>\r\n]+)>|((?:\\.|[^()\s\\]|\((?:\\.|[^()\s\\])*\))+))(?:[ \t]+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|\(((?:\\.|[^)\\])*)\)))?[ \t]*\)$/;
  const htmlImage = /^<img(?=[ \t/])(?:[ \t]+[a-z][\w:-]*[ \t]*=[ \t]*(?:"[^"]*"|'[^']*'|[^ \t"'=<>]+))*[ \t]*\/?>$/i;

  function escapeImageHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function decodeImageMarkdown(text) {
    const entities = document.createElement('textarea');
    entities.innerHTML = text.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_{|}~])/g, '$1').replace(/</g, '&lt;');
    return entities.value;
  }

  function validImageDimension(value) {
    return value === '' || (/^[1-9]\d{0,3}$/.test(value) && Number(value) <= 4096);
  }

  function validateImage(image) {
    if (!/^https?:\/\/[^\s]+$/i.test(image.src) ||
        !validImageDimension(image.width) || !validImageDimension(image.height)) return null;
    try {
      return new URL(image.src).hostname ? image : null;
    } catch {
      return null;
    }
  }

  function readImageElement(element, caption = '') {
    if (element?.tagName !== 'IMG') return null;
    const supported = ['src', 'alt', 'title', 'width', 'height'];
    if (element.getAttributeNames().some(name => !supported.includes(name))) return null;
    const image = { caption };
    for (const name of supported) image[name] = element.getAttribute(name) ?? '';
    return validateImage(image);
  }

  function readStandaloneImage(text) {
    const md = markdownImage.exec(text);
    if (!md && !htmlImage.test(text)) return null;
    if (!md) {
      const fragment = document.createElement('template');
      fragment.innerHTML = text;
      return readImageElement(fragment.content.firstElementChild);
    }
    const alt = decodeImageMarkdown(md[1]);
    return validateImage({
      src: decodeImageMarkdown(md[2] ?? md[3]),
      alt, caption: alt, title: decodeImageMarkdown(md[4] ?? md[5] ?? md[6] ?? ''),
      width: '', height: '',
    });
  }

  function renderImageLayout(images, layout) {
    const row = layout === 'row' && images.length > 1;
    const defaultWidth = row ? String(Math.floor(640 / images.length)) : '';
    const parts = images.map(image => {
      const { src, alt, title, height, caption } = image;
      const width = image.width || defaultWidth;
      const imageTag = '<img' + Object.entries({ src, alt, title, width, height })
        .filter(([name, value]) => value || name === 'alt')
        .map(([name, value]) => ' ' + name + '="' + escapeImageHtml(value) + '"').join('') + '>';
      return imageTag + (caption ? '<br><em>' + escapeImageHtml(caption) + '</em>' : '');
    });
    if (row) {
      return '<table class="' + imageLayoutClass + '"><tbody><tr><td>' + parts.join('</td><td>') + '</td></tr></tbody></table>';
    }
    return '<div class="' + imageLayoutClass + '"><p>' + parts.join('</p><p>') + '</p></div>';
  }

  function readImageLayout(text) {
    if (!text.startsWith('<div class="' + imageLayoutClass + '">') &&
        !text.startsWith('<table class="' + imageLayoutClass + '">')) return null;
    const fragment = document.createElement('template');
    fragment.innerHTML = text;
    const root = fragment.content.firstElementChild;
    const layout = root.tagName === 'TABLE' ? 'row' : 'stack';
    const parent = layout === 'row' ? root.querySelector('tbody > tr') : root;
    if (!parent || !parent.children.length || parent.children.length > maxImagesPerEdit) return null;
    const images = Array.from(parent.children, element =>
      readImageElement(element.firstElementChild, element.querySelector('em')?.textContent ?? '')
    );
    // Only reopen blocks generated by this tool. Preserve hand-edited HTML.
    if (images.some(image => !image) || renderImageLayout(images, layout) !== text) return null;
    return { images, layout };
  }

  function findImageEdit(cm) {
    imageEditSession = null;
    const doc = cm.getDoc();
    if (doc.listSelections().length !== 1) return null;
    const start = doc.getCursor('start');
    const end = doc.getCursor('end');
    let first = start.line;
    let last = end.line - (end.line > first && end.ch === 0 ? 1 : 0);
    while (first < last && !doc.getLine(first).trim()) first++;
    while (last > first && !doc.getLine(last).trim()) last--;
    const from = { line: first, ch: 0 };
    const to = { line: last, ch: doc.getLine(last).length };
    const source = doc.getRange(from, to);
    const lines = source.split(doc.lineSeparator()).filter(line => line.trim());
    if (!lines.length || lines.length > maxImagesPerEdit) return null;
    if (lines.some(line => /^[ \t]/.test(line))) return null;
    const existing = first === last ? readImageLayout(source.trim()) : null;
    const images = existing?.images ?? lines.map(line => readStandaloneImage(line.trim()));
    if (images.some(image => !image)) return null;
    const protectedRange = Array.from(scanInlineTags(doc).values()).flat().some(tag =>
      tag.literal && !tag.paragraphBreak && tag.from.line < tag.to.line &&
      tag.from.line <= last && tag.to.line >= first &&
      (tag.from.line < last || tag.from.ch < to.ch) &&
      (tag.to.line > first || tag.to.ch > from.ch)
    );
    if (protectedRange) return null;
    const layout = existing?.layout ?? (images.length > 1 ? 'row' : 'stack');
    imageEditSession = { cm, doc, from, to, source, images };
    return { images, layout };
  }

  function applyImageEdit(cm, params) {
    const session = imageEditSession;
    if (!session || session.cm !== cm || session.doc !== cm.getDoc()) return false;
    const { doc, from, to, source, images } = session;
    if (doc.getRange(from, to) !== source ||
        !Array.isArray(params.images) || params.images.length !== images.length ||
        !['row', 'stack'].includes(params.layout)) return false;
    const edited = images.map((image, index) => {
      const input = params.images[index];
      if (!input || !['width', 'alt', 'caption'].every(name => typeof input[name] === 'string') ||
          !validImageDimension(input.width) || /[\r\n]/.test(input.alt + input.caption)) return null;
      const { width, alt, caption } = input;
      return { ...image, width, alt, caption, height: width === image.width ? image.height : '' };
    });
    if (edited.some(image => !image)) return false;

    const unchangedSingle = images.length === 1 &&
      ['width', 'alt', 'caption'].every(name => edited[0][name] === images[0][name]);
    const text = renderImageLayout(edited, params.layout);
    if (unchangedSingle || text === source) {
      cm.focus();
      return true;
    }
    // Raw HTML blocks need blank lines around them to leave paragraphs intact.
    const leading = from.line > doc.firstLine() && doc.getLine(from.line - 1).trim() ? '\n' : '';
    const trailing = to.line < doc.lastLine() && doc.getLine(to.line + 1).trim() ? '\n' : '';
    cm.operation(() => {
      doc.replaceRange(leading + text + trailing, from, to);
      doc.setCursor({ line: from.line + Number(Boolean(leading)), ch: 0 });
    });
    cm.focus();
    return true;
  }

  window.addEventListener('veb:command', (e) => {
    let payload = {};
    try {
      payload = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail || {};
    } catch (err) {
      return;
    }

    const { action, params = {} } = payload;
    const cm = getCM();
    let response = { ok: false, ready: !!cm };

    if (!cm) {
      document.documentElement.dataset.vebResult = JSON.stringify(response);
      return;
    }

    try {
      switch (action) {
        case 'getState':
          response = {
            ok: true,
            ...buildState(cm, !!params.includeStats),
          };
          break;

        case 'setCleanMode':
          cleanModeEnabled = !!params.enabled;
          refreshCleanViewMarkers(cm);
          response = {
            ok: true,
            cleanMode: cleanModeEnabled,
            ...buildState(cm, true),
          };
          break;

        case 'wrapInline':
          handleWrapInline(cm, params);
          response = { ok: true, ...buildState(cm, true) };
          break;

        case 'insertBlock':
          handleInsertBlock(cm, params);
          response = { ok: true, ...buildState(cm, true) };
          break;

        case 'getImageEdit':
          response = { ok: true, ready: true, imageEdit: findImageEdit(cm) };
          break;

        case 'applyImageEdit':
          response = { ok: applyImageEdit(cm, params), ready: true };
          break;

        default:
          response = { ok: false, error: 'Unknown action: ' + action };
      }
    } catch (err) {
      response = { ok: false, error: String(err && err.message ? err.message : err) };
    }

    document.documentElement.dataset.vebResult = JSON.stringify(response);
  });
})();
