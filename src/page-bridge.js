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

  // Follow list indentation and quote markers before interpreting block syntax.
  // Leaving a container also ends its fenced code or literal HTML.
  function* markdownLines(doc, firstLine = doc.firstLine(), lastLine = doc.lastLine()) {
    const containers = []; // Zero for a quote, indentation width for a list item.
    const rawOpening = /^ {0,3}<(?:pre|script|style|textarea)(?=[ \t>]|$)/i;
    const rawClosing = /<\/(?:pre|script|style|textarea)>/i;
    let fence = '';
    let htmlEnd = null;
    for (let line = doc.firstLine(); line <= lastLine; line++) {
      const text = doc.getLine(line);
      let offset = 0;
      let depth = 0;
      for (const width of containers) {
        const rest = text.slice(offset);
        if (width === 0) {
          const quote = /^ {0,3}>[ \t]?/.exec(rest);
          if (!quote) break;
          offset += quote[0].length;
        } else if (rest.startsWith(' '.repeat(width))) {
          offset += width;
        } else if (rest.startsWith('\t')) {
          offset++;
        } else if (rest.trim()) {
          break;
        }
        depth++;
      }
      const closedContainer = depth !== containers.length;
      if (closedContainer) {
        containers.length = depth;
        fence = '';
        htmlEnd = null;
      }

      const continuationOffset = offset;
      let listItem = false;
      if (!fence && !htmlEnd) {
        while (offset < text.length) {
          const marker = /^ {0,3}(?:>[ \t]?|(?:[-+*]|\d{1,9}[.)])(?:[ \t]{1,4}(?![ \t])|[ \t]|$))/.exec(text.slice(offset));
          if (!marker) break;
          listItem = !marker[0].includes('>');
          containers.push(listItem ? marker[0].length : 0);
          offset += marker[0].length;
        }
      }

      const content = text.slice(offset);
      let literal = true;
      if (fence) {
        const delimiter = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(content);
        if (delimiter?.[1].startsWith(fence)) fence = '';
      } else if (htmlEnd) {
        if (htmlEnd.test(content)) htmlEnd = null;
      } else if (/^ {0,3}<!--/.test(content)) {
        if (!content.includes('-->', content.indexOf('<!--') + 4)) htmlEnd = /-->/;
      } else if (rawOpening.test(content)) {
        if (!rawClosing.test(content)) htmlEnd = rawClosing;
      } else {
        const opener = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(content);
        if (opener && (opener[1][0] === '~' || !opener[2].includes('`'))) {
          fence = opener[1];
        } else {
          literal = /^(?: {4}|\t)\s*\S/.test(content);
        }
      }
      if (line >= firstLine) {
        yield { line, text, offset, literal, listItem, continuationOffset, closedContainer };
      }
    }
  }

  function scanInlineTags(doc) {
    const lines = new Map();
    const openTags = [];
    const firstLine = doc.firstLine();
    const lastLine = doc.lastLine();
    let blockStart = firstLine;
    let literalStart = null;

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

    for (const { line, text, literal } of markdownLines(doc)) {
      if (literal) {
        if (literalStart === null) {
          scanBlock(line - 1);
          openTags.length = 0;
          literalStart = line;
        }
        blockStart = line + 1;
        continue;
      }
      if (literalStart !== null) {
        excludeBlock(literalStart, line - 1);
        literalStart = null;
      }
      if (!text.trim()) {
        scanBlock(line - 1);
        excludeBlock(line, line, true);
        blockStart = line + 1;
      }
    }
    if (literalStart !== null) excludeBlock(literalStart, lastLine);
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

  function codeSpanMarkers(text) {
    let width = 1;
    for (const run of text.matchAll(/`+/g)) width = Math.max(width, run[0].length + 1);
    const fence = '`'.repeat(width);
    const pad = /^`|`$/.test(text) || (/^ .* $/s.test(text) && /[^ ]/.test(text));
    return pad ? [fence + ' ', ' ' + fence] : [fence, fence];
  }

  function toggleMarkdown(cm, format) {
    const doc = cm.getDoc();
    const selectionStart = doc.getCursor('start');
    const selected = doc.getRange(selectionStart, doc.getCursor('end'));
    if (!selected) return;
    const code = format === 'code';
    const markers = { bold: '**', italic: '*', strike: '~~' };
    if (!code && !Object.hasOwn(markers, format)) return;
    const text = code ? selected : selected.trim();
    if (!text) return;
    const start = doc.indexFromPos(selectionStart) + selected.indexOf(text);
    const end = start + text.length;
    let from = start;
    let to = end;
    let inner = text;
    let [opening, closing] = code ? codeSpanMarkers(text) : [markers[format], markers[format]];
    const startPos = doc.posFromIndex(start);
    const endPos = doc.posFromIndex(end);
    const before = doc.getLine(startPos.line).slice(0, startPos.ch);
    const after = doc.getLine(endPos.line).slice(endPos.ch);
    const candidates = [[opening, closing]];
    if (format === 'italic') candidates.push(['_', '_']);

    // Prefer an outer pair to delimiters that belong to the selected text itself.
    const outer = candidates.find(([left, right]) => {
      if (!before.endsWith(left) || !after.startsWith(right)) return false;
      if (format === 'italic') {
        const beforeRun = before.match(left === '*' ? /\*+$/ : /_+$/)[0].length;
        const afterRun = after.match(left === '*' ? /^\*+/ : /^_+/)[0].length;
        return beforeRun % 2 === 1 && afterRun % 2 === 1;
      }
      return true;
    });
    if (outer) {
      from -= outer[0].length;
      to += outer[1].length;
      opening = closing = '';
    } else {
      const pair = code ? text.match(/^(`+)(?!`)([\s\S]+?)(?<!`)\1$/) : null;
      const enclosed = !code && candidates.find(([left, right]) => {
        if (text.length <= left.length + right.length || !text.startsWith(left) || !text.endsWith(right)) {
          return false;
        }
        if (format !== 'italic') return true;
        if (text.startsWith(left + left) || text.endsWith(right + right)) return false;
        // Two separate spans, e.g. *a* + *b*, do not share an outer pair.
        const innerMarks = left === '*' ? /(?<![\\*])\*(?!\*)/g : /(?<![\\_])_(?!_)/g;
        return (text.slice(1, -1).match(innerMarks) || []).length < 2;
      });
      if (pair || enclosed) {
        inner = pair ? pair[2] : text.slice(enclosed[0].length, -enclosed[1].length);
        if (pair && /^ .* $/s.test(inner) && /[^ ]/.test(inner)) inner = inner.slice(1, -1);
        opening = closing = '';
      } else if (format === 'italic' && /^\*(?!\*)[\s\S]*(?<!\*)\*$/.test(text)) {
        opening = closing = '_';
      }
    }
    cm.operation(() => {
      doc.replaceRange(opening + inner + closing, doc.posFromIndex(from), doc.posFromIndex(to));
      const innerStart = from + opening.length;
      doc.setSelection(doc.posFromIndex(innerStart), doc.posFromIndex(innerStart + inner.length));
    });
    cm.focus();
  }

  function headingBounds(text, offset) {
    const content = text.slice(offset);
    const [, indent, hashes, space] = /^( {0,3})(?:(#{1,6})([ \t]+|$))?/.exec(content);
    const start = offset + indent.length;
    if (!hashes) return { start, end: start, level: 0, closing: text.length };
    const end = start + hashes.length + space.length;
    // A closing hash sequence requires whitespace. C# and escaped hashes are text.
    const suffix = /[ \t]+#+[ \t]*$/.exec(content);
    const closing = suffix ? Math.max(end, offset + suffix.index) : text.length;
    return { start, end, level: hashes.length, closing };
  }

  function isHeadingParagraph(block) {
    if (block.literal || headingBounds(block.text, block.offset).level) return false;
    const text = block.text.slice(block.offset).trim();
    return Boolean(text) && !/^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(text) &&
      !/^\[[^\]]+\]:/.test(text);
  }

  function headingTarget(doc, line) {
    const blocks = markdownLines(doc);
    const paragraph = [];
    let current;
    for (const block of blocks) {
      if (block.line === line) current = block;
      if (block.closedContainer || block.literal) paragraph.length = 0;
      // Read continuations before new list markers: a lone "-" can underline a heading.
      const underline = paragraph.length && /^ {0,3}(=+|-+)[ \t]*$/.exec(
        block.text.slice(block.continuationOffset)
      );
      if (underline) {
        if (current && paragraph[0].line <= line) {
          return {
            current,
            paragraph,
            delimiter: block,
            level: underline[1][0] === '=' ? 1 : 2,
            next: blocks.next().value,
          };
        }
        paragraph.length = 0;
      } else {
        if (block.offset !== block.continuationOffset) paragraph.length = 0;
        if (isHeadingParagraph(block)) paragraph.push(block);
        else paragraph.length = 0;
      }
      if (current && (!paragraph.length || paragraph[0].line > line)) break;
    }
    return { current };
  }

  function toggleSetextHeading(doc, target, level) {
    const { paragraph, delimiter, next } = target;
    const end = { line: delimiter.line, ch: delimiter.text.length };
    if (target.level === level) {
      const last = paragraph.at(-1);
      const joinsNextParagraph = next && next.offset === next.continuationOffset &&
        isHeadingParagraph(next);
      const separator = joinsNextParagraph
        ? '\n' + delimiter.text.slice(0, delimiter.continuationOffset).trimEnd()
        : '';
      doc.replaceRange(separator, { line: last.line, ch: last.text.length }, end);
      return;
    }

    const first = paragraph[0];
    const { start } = headingBounds(first.text, first.offset);
    const label = paragraph.map(({ text, offset }) => text.slice(offset).trim()).join(' ')
      .replace(/([ \t]+)(#+)$/, '$1\\$2');
    doc.replaceRange('#'.repeat(level) + ' ' + label, { line: first.line, ch: start }, end);
  }

  function toggleHeading(cm, level) {
    if (![2, 3, 4].includes(level)) return;
    const doc = cm.getDoc();
    const line = doc.getCursor().line;
    const target = headingTarget(doc, line);
    if (target.delimiter) {
      toggleSetextHeading(doc, target, level);
      return;
    }
    const block = target.current;
    if (block.literal) return;
    const heading = headingBounds(block.text, block.offset);
    const remove = heading.level === level;
    const prefix = remove ? '' : '#'.repeat(level) + ' ';
    cm.operation(() => {
      if (remove && heading.closing < block.text.length) {
        doc.replaceRange('', { line, ch: heading.closing }, { line, ch: block.text.length });
      }
      doc.replaceRange(prefix, { line, ch: heading.start }, { line, ch: heading.end });
    });
  }

  // Locate the URL separately so editing it preserves the label and optional title.
  function* inlineLinks(text) {
    const brackets = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\\') {
        i++;
        continue;
      }
      if (text[i] === '`') {
        const ticks = /^`+/.exec(text.slice(i))[0];
        const closer = new RegExp('(?<!`)' + ticks + '(?!`)', 'g');
        closer.lastIndex = i + ticks.length;
        i = closer.test(text) ? closer.lastIndex - 1 : i + ticks.length - 1;
        continue;
      }
      if (text[i] === '[') brackets.push(i);
      if (text[i] !== ']' || !brackets.length) continue;
      const opening = brackets.pop();
      if (text[i + 1] !== '(' || text[opening - 1] === '!') continue;

      let pos = i + 2;
      while (/[ \t]/.test(text.charAt(pos)) && pos < text.length) pos++;
      const angle = text[pos] === '<';
      const from = angle ? ++pos : pos;
      let depth = 0;
      while (pos < text.length) {
        const ch = text[pos];
        if (ch === '\\' && pos + 1 < text.length) {
          pos += 2;
          continue;
        }
        if (angle ? ch === '>' : /\s/.test(ch) || (ch === ')' && !depth)) break;
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        pos++;
      }
      const to = pos;
      if (angle && text[pos++] !== '>') continue;
      const closing = /^(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\)))?[ \t]*\)/.exec(text.slice(pos));
      if (!closing) continue;
      const end = pos + closing[0].length;
      yield { start: opening, labelEnd: i, end, from, to };
      i = end - 1;
      brackets.length = 0;
    }
  }

  function escapeLinkLabel(label) {
    // Preserve existing escapes and balanced brackets, including inline formatting.
    const result = label.split('');
    const open = [];
    for (let i = 0; i < result.length; i++) {
      if (result[i] === '\\') {
        if (++i === result.length) result[i - 1] = '\\\\';
      } else if (result[i] === '[') {
        open.push(i);
      } else if (result[i] === ']') {
        if (open.length) open.pop();
        else result[i] = '\\]';
      }
    }
    for (const i of open) result[i] = '\\[';
    return result.join('');
  }

  function linkLabel(text) {
    // A link cannot contain another link. Retain the visible, formatted label.
    let result = '';
    let cursor = 0;
    for (const link of inlineLinks(text)) {
      result += text.slice(cursor, link.start) + text.slice(link.start + 1, link.labelEnd);
      cursor = link.end;
    }
    return escapeLinkLabel(result + text.slice(cursor));
  }

  function linkRanges(doc, start, end) {
    const ranges = [];
    let paragraph = null;
    for (const { line, text, offset, literal, listItem } of markdownLines(doc, start.line, end.line)) {
      if (literal || !text.trim()) {
        paragraph = null;
        continue;
      }
      const heading = headingBounds(text, offset);
      const task = listItem && /^\[[ xX]\][ \t]+/.exec(text.slice(offset));
      const contentStart = task ? offset + task[0].length : heading.end;
      const from = Math.max(line === start.line ? start.ch : 0, contentStart);
      const to = Math.min(line === end.line ? end.ch : text.length, heading.closing);
      const part = text.slice(from, to);
      if (!part.trim()) {
        paragraph = null;
        continue;
      }
      const finish = { line, ch: from + part.trimEnd().length };
      if (paragraph && !offset && !heading.level) {
        paragraph.to = finish;
      } else {
        const ch = from + part.length - part.trimStart().length;
        paragraph = { from: { line, ch }, to: finish };
        ranges.push(paragraph);
      }
      if (heading.level) paragraph = null;
    }
    return ranges;
  }

  function editLink(cm) {
    const doc = cm.getDoc();
    const start = doc.getCursor('start');
    const end = doc.getCursor('end');
    let first = start.line;
    let last = end.line;
    while (first > doc.firstLine() && doc.getLine(first - 1).trim()) first--;
    while (last < doc.lastLine() && doc.getLine(last + 1).trim()) last++;
    const blockStart = { line: first, ch: 0 };
    const offset = doc.indexFromPos(blockStart);
    const block = doc.getRange(blockStart, { line: last, ch: doc.getLine(last).length });
    const selectionStart = doc.indexFromPos(start) - offset;
    const selectionEnd = doc.indexFromPos(end) - offset;
    for (const link of inlineLinks(block)) {
      if (selectionStart >= link.end || selectionEnd < link.start) continue;
      if (selectionStart >= link.start && selectionEnd <= link.end) {
        doc.setSelection(doc.posFromIndex(offset + link.from), doc.posFromIndex(offset + link.to));
        return;
      }
      // A partially selected link would leave broken Markdown outside the edit.
      if (selectionEnd > link.start && (selectionStart > link.start || selectionEnd < link.end)) return;
    }

    const ranges = selectionStart === selectionEnd ? [{ from: start, to: end }] : linkRanges(doc, start, end);
    if (!ranges.length) return;
    const destination = 'https://';
    const urlStarts = [];
    let replacement = '';
    let cursor = start;
    for (const range of ranges) {
      const label = linkLabel(doc.getRange(range.from, range.to)) || '링크';
      replacement += doc.getRange(cursor, range.from) + '[' + label + '](';
      urlStarts.push(offset + selectionStart + replacement.length);
      replacement += destination + ')';
      cursor = range.to;
    }
    replacement += doc.getRange(cursor, end);
    cm.operation(() => {
      doc.replaceRange(replacement, start, end);
      doc.setSelections(urlStarts.map(index => ({
        anchor: doc.posFromIndex(index),
        head: doc.posFromIndex(index + destination.length),
      })));
    });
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

        case 'toggleMarkdown':
          toggleMarkdown(cm, params.format);
          response = { ok: true };
          break;

        case 'toggleHeading':
          toggleHeading(cm, params.level);
          response = { ok: true };
          break;

        case 'editLink':
          editLink(cm);
          response = { ok: true };
          break;

        case 'insertBlock':
          handleInsertBlock(cm, params);
          response = { ok: true, ...buildState(cm, true) };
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
