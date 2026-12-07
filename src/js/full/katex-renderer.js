// KaTeX formula renderer (Full edition only).
//
// Reached exclusively through the `#edition` dynamic import, so the Lite build
// never bundles KaTeX. Rendering is synchronous and bounded: every formula is
// rendered with `trust: false`, so TeX cannot emit HTML commands, and the result
// still has to pass the MathML policy in security/sanitizer.js.

import katex from 'katex';

import { sanitizeMathFragment } from '../security/sanitizer.js';

export const MATH_LIMITS = Object.freeze({
  maxFormulas: 200,
  maxSourceCharacters: 4000,
  maxExpand: 1000,
  maxSize: 20,
});

function showError(container, message) {
  container.dataset.mathState = 'error';
  container.title = message;
}

function renderOne(container, { isCurrent, getSource }) {
  if (!isCurrent() || !container.isConnected) return;

  const { tex, displayMode } = getSource(container);
  if (!tex) return;
  if (tex.length > MATH_LIMITS.maxSourceCharacters) {
    showError(container, 'This formula is longer than the safe rendering limit.');
    return;
  }

  container.dataset.mathState = 'rendering';
  try {
    const markup = katex.renderToString(tex, {
      displayMode,
      output: 'htmlAndMathml',
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      maxExpand: MATH_LIMITS.maxExpand,
      maxSize: MATH_LIMITS.maxSize,
    });
    const fragment = sanitizeMathFragment(markup);
    if (!fragment.firstElementChild) {
      throw new Error('The rendered formula did not pass validation.');
    }
    container.replaceChildren(fragment);
    container.dataset.mathState = 'rendered';
  } catch (error) {
    showError(
      container,
      error instanceof Error ? error.message : 'The formula could not be rendered.',
    );
  }
}

export const mathRenderer = Object.freeze({
  id: 'katex',

  render(containers, options) {
    for (const overflow of containers.slice(MATH_LIMITS.maxFormulas)) {
      showError(overflow, `Only ${MATH_LIMITS.maxFormulas} formulas are rendered per document.`);
    }
    for (const container of containers.slice(0, MATH_LIMITS.maxFormulas)) {
      renderOne(container, options);
    }
    return Promise.resolve();
  },
});
