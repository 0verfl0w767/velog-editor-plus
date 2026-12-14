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
  let activeImageMarkers = [];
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

  function clearInlineMarkers() {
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

  function markImageLine(doc, { from, to, image, source }) {
    const widget = document.createElement('span');
    widget.className = 'veb-cm-image';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'veb-cm-image-edit';
    const label = image.caption || image.alt;
    button.setAttribute('aria-label', label ? '이미지 편집 · ' + label : '이미지 편집');
    button.title = '이미지 편집';

    const thumbnail = document.createElement('img');
    thumbnail.alt = image.alt;
    thumbnail.loading = 'lazy';
    thumbnail.decoding = 'async';
    thumbnail.referrerPolicy = 'no-referrer';
    thumbnail.draggable = false;
    if (image.ratio) {
      const [width, height] = image.ratio.split(':').map(Number);
      thumbnail.style.width = `calc(var(--veb-cm-image-max-height) * ${width / height})`;
      thumbnail.style.aspectRatio = width + ' / ' + height;
      thumbnail.style.objectFit = image.fit;
    }
    const missing = document.createElement('span');
    missing.className = 'veb-cm-image-missing';
    missing.textContent = '사진을 불러오지 못했어요';
    missing.hidden = true;
    const icon = document.createElement('span');
    icon.className = 'veb-cm-image-edit-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="m16 3 5 5-12 12-6 1 1-6Zm-3 3 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    button.append(thumbnail, missing, icon);

    widget.appendChild(button);
    if (image.caption) {
      const description = document.createElement('span');
      description.className = 'veb-cm-image-label';
      description.textContent = image.caption;
      widget.appendChild(description);
    }

    const marker = doc.markText(from, to, { replacedWith: widget, inclusiveLeft: false, inclusiveRight: false });
    activeImageMarkers.push({ doc, marker, source });
    thumbnail.addEventListener('load', () => marker.changed(), { once: true });
    thumbnail.addEventListener('error', () => {
      thumbnail.hidden = true;
      missing.hidden = false;
      marker.changed();
    }, { once: true });
    thumbnail.src = image.src;
    button.addEventListener('click', () => {
      const range = marker.find();
      if (range) button.dispatchEvent(new CustomEvent('veb:edit-image', { bubbles: true, detail: range.from.line }));
    });
  }

  function syncImageMarkers(doc, pictures) {
    // Keep the thumbnail mounted when edits elsewhere move its source line.
    const pending = new Set(pictures.values());
    activeImageMarkers = activeImageMarkers.filter(({ doc: markedDoc, marker, source }) => {
      const range = marker.find();
      const picture = markedDoc === doc && range && pictures.get(range.from.line);
      if (picture && picture.source === source && range.from.ch === picture.from.ch &&
          range.to.line === picture.to.line && range.to.ch === picture.to.ch) {
        pending.delete(picture);
        return true;
      }
      marker.clear();
      return false;
    });
    for (const picture of pending) markImageLine(doc, picture);
  }

  function blockRange(doc, start, end) {
    return {
      from: start === doc.firstLine()
        ? { line: start, ch: 0 } : { line: start - 1, ch: doc.getLine(start - 1).length },
      to: end === doc.lastLine()
        ? { line: end, ch: doc.getLine(end).length } : { line: end + 1, ch: 0 },
      literal: true,
    };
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
      addTag({ ...blockRange(doc, start, end), paragraphBreak });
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
          addTag({ from, to, literal: true, inlineComment: token.startsWith('<!--') });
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
      clearInlineMarkers();
      if (!cleanModeEnabled) {
        syncImageMarkers(doc, new Map());
        return;
      }

      const tagsByLine = scanInlineTags(doc);
      const pictures = getImageLines(doc, tagsByLine);
      syncImageMarkers(doc, pictures);

      const styles = [];
      const openingMarkers = new Map();
      for (let line = doc.firstLine(); line <= doc.lastLine(); line++) {
        if (pictures.has(line)) continue;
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

  function compareTagPositions(a, b) {
    return a.from.line - b.from.line || a.from.ch - b.from.ch;
  }

  function applyInlineChanges(doc, changes, includeMarkers = false) {
    if (!changes.length) return;
    let selectionStart;
    let selectionEnd;
    let offset = 0;
    for (const change of changes) {
      const start = change.from + offset;
      selectionStart ??= start + (includeMarkers ? 0 : change.contentOffset);
      selectionEnd = start + (includeMarkers ? change.replacement.length : change.contentOffset + change.contentLength);
      offset += change.replacement.length - (change.to - change.from);
    }
    for (let index = changes.length - 1; index >= 0; index--) {
      const { from, to, replacement } = changes[index];
      doc.replaceRange(replacement, doc.posFromIndex(from), doc.posFromIndex(to));
    }
    doc.setSelection(doc.posFromIndex(selectionStart), doc.posFromIndex(selectionEnd));
  }

  function applyStyleSelection(doc, from, to, prefix, kind, tagsByLine, photoBlocks) {
    const css = styledSpanPattern.exec(prefix)?.[1];
    if (!css) return false;
    const incoming = readInlineStyle(css);
    if (incoming.kind !== kind) return false;

    const start = doc.indexFromPos(from);
    const end = doc.indexFromPos(to);
    const tags = Array.from(tagsByLine.values()).flat();
    if (photoBlocks.length) {
      tags.push(...photoBlocks);
      tags.sort(compareTagPositions);
    }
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
      return {
        from: range.from, to: range.to, replacement,
        contentOffset: before.length + opening.length, contentLength: text.length,
      };
    });
    applyInlineChanges(doc, changes);
    return true;
  }

  function inlineWrapChange(doc, start, end, { prefix, suffix, placeholder }, split = false) {
    const selected = doc.getRange(start, end);
    let from = doc.indexFromPos(start);
    let to = doc.indexFromPos(end);
    let text = selected || placeholder;
    let opening = prefix;
    let closing = suffix;

    // A split range can include one delimiter while the other sits just outside the selection.
    if (selected && selected.length >= prefix.length + suffix.length &&
        selected.startsWith(prefix) && selected.endsWith(suffix)) {
      text = selected.slice(prefix.length, selected.length - suffix.length);
      opening = closing = '';
    } else {
      const before = start.ch >= prefix.length &&
        doc.getRange({ line: start.line, ch: start.ch - prefix.length }, start) === prefix;
      const after = doc.getRange(end, { line: end.line, ch: end.ch + suffix.length }) === suffix;
      if (before && after) {
        from -= prefix.length;
        to += suffix.length;
        text = selected;
        opening = closing = '';
      } else if (split && before && selected.endsWith(suffix)) {
        from -= prefix.length;
        text = selected.slice(0, selected.length - suffix.length);
        opening = closing = '';
      } else if (split && selected.startsWith(prefix) && after) {
        to += suffix.length;
        text = selected.slice(prefix.length);
        opening = closing = '';
      }
    }

    return { from, to, replacement: opening + text + closing, contentOffset: opening.length, contentLength: text.length };
  }

  function inlineRangesOutsidePhotos(doc, start, end, tagsByLine, photoBlocks) {
    const boundaries = Array.from(tagsByLine.values()).flat().filter(tag =>
      tag.paragraphBreak || (tag.literal && tag.from.line < tag.to.line)
    );
    boundaries.push(...photoBlocks);
    boundaries.sort(compareTagPositions);
    return splitSelectionAtTags(doc, boundaries, [], start, end).flatMap(range => {
      const text = doc.getRange(doc.posFromIndex(range.start), doc.posFromIndex(range.end));
      const trimmed = text.trim();
      if (!trimmed) return [];
      const from = range.start + text.length - text.trimStart().length;
      return [{ start: from, end: from + trimmed.length }];
    });
  }

  function wrapOutsidePhotos(doc, start, end, options, tagsByLine, photoBlocks) {
    const ranges = inlineRangesOutsidePhotos(doc, start, end, tagsByLine, photoBlocks);
    const changes = ranges.map(range =>
      inlineWrapChange(doc, doc.posFromIndex(range.start), doc.posFromIndex(range.end), options, true)
    );
    applyInlineChanges(doc, changes);
  }

  function handleWrapInline(cm, params) {
    const doc = cm.getDoc();
    const options = {
      prefix: params.prefix || '',
      suffix: params.suffix || '',
      placeholder: params.placeholder || '텍스트',
    };
    const styleKind = params.styleKind || '';

    const selStart = doc.getCursor('start');
    const selEnd = doc.getCursor('end');
    const selected = doc.getRange(selStart, selEnd);

    cm.operation(() => {
      const tagsByLine = scanInlineTags(doc);
      const pictures = getImageLines(doc, tagsByLine, selStart.line, selEnd.line);
      const photoBlocks = Array.from(pictures.keys(), line => blockRange(doc, line, line));
      if (selected && styleKind &&
          applyStyleSelection(doc, selStart, selEnd, options.prefix, styleKind, tagsByLine, photoBlocks)) {
        return;
      }
      if (photoBlocks.length) {
        wrapOutsidePhotos(doc, doc.indexFromPos(selStart), doc.indexFromPos(selEnd), options, tagsByLine, photoBlocks);
        return;
      }
      applyInlineChanges(doc, [inlineWrapChange(doc, selStart, selEnd, options)]);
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
    const from = doc.getCursor('start');
    const to = doc.getCursor('end');
    if (!doc.getRange(from, to)) return;
    const start = doc.indexFromPos(from);
    const end = doc.indexFromPos(to);
    const tagsByLine = scanInlineTags(doc);
    const pictures = getImageLines(doc, tagsByLine, from.line, to.line);
    const photoBlocks = Array.from(pictures.keys(), line => blockRange(doc, line, line));
    const ranges = photoBlocks.length
      ? inlineRangesOutsidePhotos(doc, start, end, tagsByLine, photoBlocks)
      : [{ start, end }];
    const changes = ranges.map(range => markdownToggleChange(doc, range, format)).filter(Boolean);
    if (!changes.length) return;
    // Keep both outer markers in a selection that will be split around photos again.
    cm.operation(() => applyInlineChanges(doc, changes, changes.length > 1));
    cm.focus();
  }

  function markdownToggleChange(doc, range, format) {
    const selected = doc.getRange(doc.posFromIndex(range.start), doc.posFromIndex(range.end));
    const code = format === 'code';
    const markers = { bold: '**', italic: '*', strike: '~~' };
    if (!code && !Object.hasOwn(markers, format)) return;
    const text = code ? selected : selected.trim();
    if (!text) return;
    const start = range.start + selected.indexOf(text);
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
    return { from, to, replacement: opening + inner + closing, contentOffset: opening.length, contentLength: inner.length };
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

  function isThematicBreak(text) {
    return /^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(text.trim());
  }

  function setextLevel(text) {
    const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(text);
    return underline ? (underline[1][0] === '=' ? 1 : 2) : 0;
  }

  function isHeadingParagraph(block) {
    if (block.literal || headingBounds(block.text, block.offset).level) return false;
    const text = block.text.slice(block.offset).trim();
    return Boolean(text) && !isThematicBreak(text) && !/^\[[^\]]+\]:/.test(text);
  }

  function readSetextHeading(block, paragraph) {
    if (block.closedContainer || block.literal) paragraph.length = 0;
    // A lone "-" after paragraph text can be an underline instead of a list marker.
    const level = paragraph.length ? setextLevel(block.text.slice(block.continuationOffset)) : 0;
    if (level) return { level, paragraph: paragraph.splice(0) };
    const paragraphText = isHeadingParagraph(block);
    if (block.offset !== block.continuationOffset || !paragraphText) paragraph.length = 0;
    if (paragraphText) paragraph.push(block);
    return null;
  }

  function headingTarget(doc, line) {
    const blocks = markdownLines(doc);
    const paragraph = [];
    let current;
    for (const block of blocks) {
      if (!block.literal && readImageLine(doc, block.line, [])) block.literal = true;
      if (block.line === line) current = block;
      const setext = readSetextHeading(block, paragraph);
      if (setext && current && setext.paragraph[0].line <= line) {
        return { current, ...setext, delimiter: block, next: blocks.next().value };
      }
      if (current && (!paragraph.length || paragraph[0].line > line)) {
        return { current, next: block.line === line ? blocks.next().value : undefined };
      }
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
    const { current: block, next } = target;
    if (block.literal) return;
    const heading = headingBounds(block.text, block.offset);
    const remove = heading.level === level;
    const prefix = remove ? '' : '#'.repeat(level) + ' ';
    cm.operation(() => {
      if (remove && heading.end < heading.closing && next && !next.closedContainer &&
          setextLevel(next.text.slice(next.continuationOffset))) {
        // Keep the next line separate so it does not become a Setext underline.
        const container = next.text.slice(0, next.continuationOffset).trimEnd();
        doc.replaceRange(container + '\n', { line: next.line, ch: 0 });
      }
      if (remove && heading.closing < block.text.length) {
        doc.replaceRange('', { line, ch: heading.closing }, { line, ch: block.text.length });
      }
      doc.replaceRange(prefix, { line, ch: heading.start }, { line, ch: heading.end });
    });
  }

  function commentEndAt(text, index) {
    if (!text.startsWith('<!--', index)) return index;
    const end = text.indexOf('-->', index + 4);
    return end < 0 ? text.length : end + 3;
  }

  // Locate the URL separately so editing it preserves the label and optional title.
  function* inlineLinks(text) {
    const brackets = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\\') {
        i++;
        continue;
      }
      if (text[i] === '<') {
        const end = commentEndAt(text, i);
        if (end > i) {
          i = end - 1;
          continue;
        }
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
      } else if (result[i] === '<') {
        const end = commentEndAt(label, i);
        if (end > i) i = end - 1;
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

  function* linkSections(blocks) {
    let section = null;
    for (const { line, text, linkBoundary } of blocks) {
      if (linkBoundary || !text.trim()) {
        if (section) yield section;
        section = null;
        continue;
      }
      section ??= { from: { line, ch: 0 } };
      section.to = { line, ch: text.length };
    }
    if (section) yield section;
  }

  function linkRanges(blocks, start, end) {
    const ranges = [];
    let paragraph = null;
    for (const { line, text, offset, linkBoundary, listItem } of blocks) {
      if (line < start.line) continue;
      if (line > end.line) break;
      if (linkBoundary || !text.trim()) {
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
    const tagsByLine = scanInlineTags(doc);
    const pictures = getImageLines(doc, tagsByLine, first, last);
    const blocks = [...markdownLines(doc, first, last)];
    const paragraph = [];
    for (const block of blocks) {
      block.literal ||= pictures.has(block.line);
      const setext = readSetextHeading(block, paragraph);
      block.linkBoundary = block.literal || Boolean(setext) ||
        isThematicBreak(block.text.slice(block.continuationOffset));
    }

    const selectionStart = doc.indexFromPos(start);
    const selectionEnd = doc.indexFromPos(end);
    const caret = selectionStart === selectionEnd;
    if (caret && blocks[start.line - first].linkBoundary) return;
    for (const tags of tagsByLine.values()) {
      for (const tag of tags) {
        if (!tag.inlineComment) continue;
        const from = doc.indexFromPos(tag.from);
        const to = doc.indexFromPos(tag.to);
        if ((selectionStart > from && selectionStart < to) ||
            (selectionEnd > from && selectionEnd < to) ||
            (selectionStart === from && selectionEnd === to)) return;
      }
    }
    for (const section of linkSections(blocks)) {
      const offset = doc.indexFromPos(section.from);
      if (selectionEnd < offset || selectionStart > doc.indexFromPos(section.to)) continue;
      for (const link of inlineLinks(doc.getRange(section.from, section.to))) {
        const linkStart = offset + link.start;
        const linkEnd = offset + link.end;
        if (selectionStart >= linkEnd || selectionEnd < linkStart) continue;
        if (selectionStart >= linkStart && selectionEnd <= linkEnd) {
          doc.setSelection(doc.posFromIndex(offset + link.from), doc.posFromIndex(offset + link.to));
          return;
        }
        // A partially selected link would leave broken Markdown outside the edit.
        if (selectionEnd > linkStart && (selectionStart > linkStart || selectionEnd < linkEnd)) return;
      }
    }

    const ranges = caret ? [{ from: start, to: end }] : linkRanges(blocks, start, end);
    if (!ranges.length) return;
    const destination = 'https://';
    const urlStarts = [];
    let replacement = '';
    let cursor = start;
    for (const range of ranges) {
      const label = linkLabel(doc.getRange(range.from, range.to)) || '링크';
      replacement += doc.getRange(cursor, range.from) + '[' + label + '](';
      urlStarts.push(selectionStart + replacement.length);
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

  const imageLayoutClass = 'veb-image-layout';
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

  function validImageWidth(value) {
    return typeof value === 'string' && (validImageDimension(value) || /^(?:[1-9]\d?|100)%$/.test(value));
  }

  function validateImage(image) {
    if (!/^https?:\/\/[^\s]+$/i.test(image.src) ||
        !validImageWidth(image.width) || !validImageDimension(image.height)) return null;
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
      alt, caption: '', title: decodeImageMarkdown(md[4] ?? md[5] ?? md[6] ?? ''),
      width: '', height: '',
    });
  }

  function renderImageTag(image, style = '') {
    const { src, alt, title, width, height } = image;
    return '<img' + Object.entries({ src, alt, title, width, height, style })
      .filter(([name, value]) => value || name === 'alt')
      .map(([name, value]) => ' ' + name + '="' + escapeImageHtml(value) + '"').join('') + '>';
  }

  function renderEditedImage(image) {
    const { ratio, fit, caption } = image;
    const classes = ratio ? ' veb-image-' + fit + ' veb-image-ratio-' + ratio.replace(':', '-') : '';
    const style = ratio
      ? 'aspect-ratio: ' + ratio.replace(':', ' / ') + '; height: auto; object-fit: ' + fit + ';'
      : '';
    const description = caption
      ? '<p class="veb-image-caption" style="text-align: center; font-size: 0.8125rem;">' + escapeImageHtml(caption) + '</p>'
      : '';
    return '<div class="' + imageLayoutClass + ' veb-image-styled' + classes + '"><p>' +
      renderImageTag(image, style) + '</p>' + description + '</div>';
  }

  function renderLegacyImage(image, legacyCaption) {
    const { caption, originalSrc, ratio, fit } = image;
    const tag = legacyCaption ? 'em' : 'span';
    const description = caption ? '<br><' + tag + '>' + escapeImageHtml(caption) + '</' + tag + '>' : '';
    const attributes = originalSrc
      ? ' data-veb-original="' + escapeImageHtml(originalSrc) + '" data-veb-ratio="' + ratio + '" data-veb-fit="' + fit + '"'
      : '';
    return '<div class="' + imageLayoutClass + '"' + attributes + '><p>' + renderImageTag(image) + description + '</p></div>';
  }

  function readEditedImage(text) {
    if (!text.startsWith('<div class="' + imageLayoutClass)) return null;
    const fragment = document.createElement('template');
    fragment.innerHTML = text;
    const root = fragment.content.firstElementChild;
    const photograph = root?.firstElementChild?.firstElementChild;
    const caption = root?.querySelector('.veb-image-caption, em, span')?.textContent ?? '';
    const styled = root?.classList.contains('veb-image-styled');
    if (styled) photograph?.removeAttribute('style');
    const image = readImageElement(photograph, caption);
    if (!image) return null;
    if (styled) {
      const ratioClass = [...root.classList].find(name => name.startsWith('veb-image-ratio-'));
      const ratio = ratioClass?.slice('veb-image-ratio-'.length).replace('-', ':') ?? '';
      if (ratioClass && !validImageRatio(ratio)) return null;
      const fit = root.classList.contains('veb-image-contain') ? 'contain' : 'cover';
      Object.assign(image, { ratio, fit });
      return renderEditedImage(image) === text ? image : null;
    }
    const originalSrc = root.getAttribute('data-veb-original');
    if (originalSrc) {
      const ratio = root.getAttribute('data-veb-ratio');
      const fit = root.getAttribute('data-veb-fit');
      if (!validImageRatio(ratio) || !['cover', 'contain'].includes(fit) ||
          !validateImage({ ...image, src: originalSrc })) return null;
      Object.assign(image, { originalSrc, ratio, fit });
    }
    return renderLegacyImage(image, false) === text || renderLegacyImage(image, true) === text ? image : null;
  }

  function validImageRatio(ratio) {
    if (typeof ratio !== 'string' || !/^[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(ratio)) return false;
    const [width, height] = ratio.split(':').map(Number);
    return width / height >= 0.1 && width / height <= 10;
  }

  function getImageProtectedRanges(tagsByLine) {
    return Array.from(tagsByLine.values()).flat().filter(tag =>
      tag.literal && !tag.paragraphBreak && tag.from.line < tag.to.line
    );
  }

  function getImageLines(doc, tagsByLine, start = doc.firstLine(), end = doc.lastLine()) {
    const pictures = new Map();
    const protectedRanges = getImageProtectedRanges(tagsByLine);
    for (let line = start; line <= end; line++) {
      const picture = readImageLine(doc, line, protectedRanges);
      if (picture) pictures.set(line, picture);
    }
    return pictures;
  }

  function readImageLine(doc, line, protectedRanges) {
    const source = doc.getLine(line);
    if (!source || !/^(?:!\[|<img(?=[ \t/])|<div class="veb-image-layout)/i.test(source)) return null;
    const from = { line, ch: 0 };
    const to = { line, ch: source.length };
    if (protectedRanges.some(tag =>
      tag.from.line <= line && tag.to.line >= line &&
      (tag.from.line < line || tag.from.ch < to.ch) &&
      (tag.to.line > line || tag.to.ch > from.ch)
    )) return null;
    const existing = readEditedImage(source.trim());
    const image = existing || readStandaloneImage(source.trim());
    return image ? { from, to, source, image, existing: Boolean(existing) } : null;
  }

  function findImageEdit(cm, line) {
    imageEditSession = null;
    const doc = cm.getDoc();
    if (!Number.isInteger(line) || line < doc.firstLine() || line > doc.lastLine()) return null;
    const picture = readImageLine(doc, line, getImageProtectedRanges(scanInlineTags(doc)));
    if (!picture) return null;
    imageEditSession = { cm, doc, ...picture };
    return { caption: picture.image.caption, ratio: picture.image.ratio, width: picture.image.width };
  }

  function getImageChanges(cm, params) {
    const session = imageEditSession;
    if (!session || session.cm !== cm || session.doc !== cm.getDoc()) return null;
    const { doc, from, to, source, image } = session;
    const { caption, ratio, width } = params;
    if (doc.getRange(from, to) !== source || typeof caption !== 'string' || /[\r\n]/.test(caption) ||
        (ratio !== '' && !validImageRatio(ratio)) || !validImageWidth(width)) return null;
    const edited = {
      ...image, src: image.originalSrc || image.src, caption, ratio, width, fit: image.fit || 'cover',
      height: width === image.width ? image.height : '',
    };
    return { session, edited };
  }

  function replaceEditedImage(doc, { from, to }, image) {
    // Raw HTML blocks need blank lines around them to leave paragraphs intact.
    const leading = from.line > doc.firstLine() && doc.getLine(from.line - 1).trim() ? '\n' : '';
    const trailing = to.line < doc.lastLine() && doc.getLine(to.line + 1).trim() ? '\n' : '';
    doc.replaceRange(leading + renderEditedImage(image) + trailing, from, to);
    doc.setCursor({ line: from.line + Number(Boolean(leading)), ch: 0 });
  }

  function applyImageEdit(cm, params) {
    const change = getImageChanges(cm, params);
    if (!change) return false;
    const { edited, session } = change;
    const unchanged = !session.existing && !edited.ratio &&
      edited.caption === session.image.caption && edited.width === session.image.width;
    if (!unchanged && renderEditedImage(edited) !== session.source) {
      cm.operation(() => replaceEditedImage(session.doc, session, edited));
    }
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

        case 'getImageEdit':
          response = { ok: true, ready: true, imageEdit: findImageEdit(cm, params.line) };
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
