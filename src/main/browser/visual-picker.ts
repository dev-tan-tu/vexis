// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #5b: Visual Element Picker
 *
 * Self-contained DOM element picker script for the embedded Browser panel +
 * pure prompt formatter that turns a picked element, its computed styles,
 * bounding box, and recent console errors into a structured prompt snippet.
 */

export interface PickedElementInfo {
  tag: string
  id?: string | undefined
  classes: string[]
  selector: string
  text: string
  rect: { x: number; y: number; width: number; height: number }
  computedStyles: Record<string, string>
  htmlSnippet: string
  pageUrl: string
  consoleErrors?: string[] | undefined
}

/**
 * Injected into a web page via CDP / executeJavaScript. Resolves with
 * `PickedElementInfo` when the user clicks an element, or `null` on Escape.
 */
export const VISUAL_PICKER_SCRIPT = `(() => new Promise((resolve) => {
  const prev = document.getElementById('__shanflow_picker_overlay__');
  if (prev) prev.remove();

  const box = document.createElement('div');
  box.id = '__shanflow_picker_overlay__';
  Object.assign(box.style, {
    position: 'fixed',
    pointerEvents: 'none',
    zIndex: '2147483647',
    border: '2px solid #38bdf8',
    background: 'rgba(56, 189, 248, 0.14)',
    borderRadius: '4px',
    transition: 'all 40ms ease-out',
    display: 'none'
  });

  const badge = document.createElement('div');
  Object.assign(badge.style, {
    position: 'fixed',
    pointerEvents: 'none',
    zIndex: '2147483647',
    background: '#0f172a',
    color: '#e2e8f0',
    font: '11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace',
    padding: '3px 7px',
    borderRadius: '4px',
    border: '1px solid #38bdf8',
    display: 'none'
  });
  document.documentElement.append(box, badge);

  const cssSelector = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 4) {
      let s = cur.tagName.toLowerCase();
      const cls = [...cur.classList].filter((c) => c && !c.startsWith('__shanflow')).slice(0, 2);
      if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.');
      parts.unshift(s);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  let lastEl = null;
  const cleanup = () => {
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', onKey, true);
    box.remove();
    badge.remove();
  };

  const onMove = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === box || el === badge) return;
    lastEl = el;
    const r = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    badge.style.display = 'block';
    badge.style.left = Math.max(4, r.left) + 'px';
    badge.style.top = Math.max(4, r.top - 24) + 'px';
    badge.textContent = cssSelector(el) + ' (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')';
  };

  const onClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const el = lastEl || document.elementFromPoint(e.clientX, e.clientY);
    cleanup();
    if (!el) return resolve(null);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const styles = {
      display: cs.display,
      position: cs.position,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      padding: cs.padding,
      margin: cs.margin,
      borderRadius: cs.borderRadius
    };
    resolve({
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      classes: [...el.classList].slice(0, 12),
      selector: cssSelector(el),
      text: (el.innerText || '').trim().slice(0, 240),
      rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
      computedStyles: styles,
      htmlSnippet: (el.outerHTML || '').slice(0, 500),
      pageUrl: location.href
    });
  };

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
      resolve(null);
    }
  };

  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKey, true);
}))()`

export function formatPickedElementPrompt(picked: PickedElementInfo, instruction?: string): string {
  const lines: string[] = [
    instruction?.trim() ? instruction.trim() : 'Inspect and update the following UI element:',
    '',
    '```ui-element',
    `URL: ${picked.pageUrl}`,
    `Selector: ${picked.selector}`,
    `Tag: <${picked.tag}>${picked.id ? ` #${picked.id}` : ''}${picked.classes.length ? ` .${picked.classes.join('.')}` : ''}`,
    `Size: ${picked.rect.width}x${picked.rect.height} at (${picked.rect.x}, ${picked.rect.y})`
  ]
  if (picked.text) lines.push(`Text: ${JSON.stringify(picked.text)}`)
  const styleEntries = Object.entries(picked.computedStyles).filter(([, v]) => Boolean(v))
  if (styleEntries.length) {
    lines.push(`Styles: ${styleEntries.map(([k, v]) => `${k}: ${v}`).join('; ')}`)
  }
  lines.push('HTML:', picked.htmlSnippet, '```')
  if (picked.consoleErrors?.length) {
    lines.push('', '**Recent Console Errors:**')
    for (const err of picked.consoleErrors.slice(0, 5)) {
      lines.push(`- ${err}`)
    }
  }
  return lines.join('\n')
}
