// LaTeX math support for the Markdown pipeline.
//
// Marked only *recognizes* the delimiters here. Each formula becomes an inert
// placeholder that carries its TeX source as plain text, so the strict Markdown
// sanitizer policy stays exactly as it was: a document can never introduce a
// `<math>` element or a `style` attribute. `decorateMath` swaps the placeholders
// for containers and the Full-edition KaTeX renderer fills them with markup
// validated by its own profile in security/sanitizer.js.
//
// Delimiters: $$ … $$ and \[ … \] for display math, $ … $ and \( … \) for
// inline math. A `$` delimiter may not hug whitespace and a closing `$` may not
// be followed by a digit, so "$5 and $10" stays literal text.

const BLOCK_DOLLAR = /^(?: {0,3})\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$[ \t]*(?:\n+|$)/;
const BLOCK_BRACKET = /^(?: {0,3})\\\[[ \t]*\n?([\s\S]+?)\n?[ \t]*\\\][ \t]*(?:\n+|$)/;
const INLINE_DISPLAY = /^\$\$(?=\S)([\s\S]+?)(?<=\S)\$\$/;
const INLINE_DOLLAR = /^\$(?=\S)((?:\\.|[^\\$\n])+?)(?<=\S)\$(?!\d)/;
const INLINE_BRACKET = /^\\\((?=\S)((?:\\.|[^\\\n])+?)(?<=\S)\\\)/;

const BLOCK_RULES = Object.freeze([BLOCK_DOLLAR, BLOCK_BRACKET]);
const INLINE_RULES = Object.freeze([INLINE_DOLLAR, INLINE_BRACKET]);

const EMPTY_SOURCE = Object.freeze({ tex: '', displayMode: false });
const mathSources = new WeakMap();

export function getMathSource(container) {
  return mathSources.get(container) ?? EMPTY_SOURCE;
}

function escapeMathText(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const mathBlock = {
  name: 'mathBlock',
  level: 'block',
  start(src) {
    const match = /(?:^|\n) {0,3}(?=\$\$|\\\[)/.exec(src);
    return match ? match.index + match[0].length : undefined;
  },
  tokenizer(src) {
    for (const rule of BLOCK_RULES) {
      const match = rule.exec(src);
      if (!match) continue;
      const tex = match[1].trim();
      if (!tex) continue;
      return { type: 'mathBlock', raw: match[0], text: tex, displayMode: true };
    }
    return undefined;
  },
  renderer(token) {
    return `<div class="md-math md-math--display">${escapeMathText(token.text)}</div>\n`;
  },
};

const mathInline = {
  name: 'mathInline',
  level: 'inline',
  start(src) {
    const index = src.search(/\$|\\\(/);
    return index === -1 ? undefined : index;
  },
  tokenizer(src) {
    const display = INLINE_DISPLAY.exec(src);
    if (display && display[1].trim()) {
      return {
        type: 'mathInline',
        raw: display[0],
        text: display[1].trim(),
        displayMode: true,
      };
    }
    for (const rule of INLINE_RULES) {
      const match = rule.exec(src);
      if (!match) continue;
      return { type: 'mathInline', raw: match[0], text: match[1], displayMode: false };
    }
    return undefined;
  },
  renderer(token) {
    const classes = token.displayMode ? 'md-math md-math--display' : 'md-math';
    return `<span class="${classes}">${escapeMathText(token.text)}</span>`;
  },
};

/** Marked extension object; only registered when the edition renders math. */
export function createMathExtension() {
  return { extensions: [mathBlock, mathInline] };
}

/**
 * Replace sanitized placeholders with the containers the math renderer fills.
 *
 * The raw TeX stays in the container until rendering succeeds, so a document
 * remains readable when KaTeX is unavailable or rejects a formula.
 */
export function decorateMath(root) {
  const document = root.ownerDocument || globalThis.document;
  const containers = [];

  for (const placeholder of [...root.querySelectorAll('.md-math')]) {
    const isBlock = placeholder.tagName === 'div';
    const displayMode = placeholder.classList.contains('md-math--display');
    const tex = placeholder.textContent || '';

    const container = document.createElement(isBlock ? 'div' : 'span');
    container.className = isBlock ? 'math-block' : 'math-inline';
    container.dataset.mathState = 'pending';
    container.textContent = tex;

    mathSources.set(container, Object.freeze({ tex, displayMode }));
    placeholder.replaceWith(container);
    containers.push(container);
  }

  return containers;
}
