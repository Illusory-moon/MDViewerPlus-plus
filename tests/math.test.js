import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import katex from 'katex';
import { marked } from 'marked';

import { createMathExtension, decorateMath, getMathSource } from '../src/js/markdown/math.js';
import {
  resetSanitizerForTesting,
  sanitizeMarkdownHtml,
  sanitizeMathFragment,
} from '../src/js/security/sanitizer.js';

const dom = new JSDOM('<!doctype html><body></body>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
resetSanitizerForTesting(dom.window);

marked.use(createMathExtension());

function sanitizeMathHtml(markup) {
  const container = dom.window.document.createElement('div');
  container.appendChild(sanitizeMathFragment(markup));
  return container.innerHTML;
}

function decorate(html) {
  const container = dom.window.document.createElement('div');
  container.innerHTML = html;
  return { container, containers: decorateMath(container) };
}

test('math delimiters survive the Markdown policy as inert placeholders', () => {
  const inline = sanitizeMarkdownHtml(marked.parse('Inline $a^2$ text'));
  assert.match(inline, /<span class="md-math">a\^2<\/span>/);

  const display = sanitizeMarkdownHtml(marked.parse('$$\n\\frac{1}{2}\n$$'));
  assert.match(display, /<div class="md-math md-math--display">\\frac\{1\}\{2\}<\/div>/);

  const bracket = sanitizeMarkdownHtml(marked.parse('Inline \\(b\\) and\n\n\\[\\sqrt{2}\\]'));
  assert.match(bracket, /<span class="md-math">b<\/span>/);
  assert.match(bracket, /<div class="md-math md-math--display">\\sqrt\{2\}<\/div>/);
});

test('money and bare dollars stay literal text', () => {
  const clean = sanitizeMarkdownHtml(marked.parse('It costs $5 and later $10, maybe $20.'));
  assert.doesNotMatch(clean, /class="md-math/);
  assert.match(clean, /\$5 and later \$10/);
});

test('TeX source is escaped so Markdown HTML cannot resume inside a formula', () => {
  const clean = sanitizeMarkdownHtml(marked.parse('$a < b$'));
  assert.match(clean, /<span class="md-math">a &lt; b<\/span>/);
});

test('placeholders become containers that keep the exact TeX source', () => {
  const { containers } = decorate('<span class="md-math">a^2</span>');
  assert.equal(containers.length, 1);

  const [container] = containers;
  assert.equal(container.className, 'math-inline');
  assert.equal(container.dataset.mathState, 'pending');
  assert.deepEqual(getMathSource(container), { tex: 'a^2', displayMode: false });
  // The source stays readable until a renderer replaces it.
  assert.equal(container.textContent, 'a^2');
});

test('the formula policy keeps KaTeX layout but drops active content', () => {
  const markup = katex.renderToString('\\frac{a}{b}', {
    output: 'htmlAndMathml',
    throwOnError: false,
    trust: false,
  });
  const clean = sanitizeMathHtml(markup);

  assert.match(clean, /class="katex"/);
  assert.match(clean, /<math/);
  assert.match(clean, /style="height:/);
  assert.match(clean, /class="katex-html"/);

  const hostile = sanitizeMathHtml(
    '<span class="katex" style="background:url(javascript:attack())">'
      + '<script>attack()</script><math><mtext>x</mtext></math></span>',
  );
  assert.doesNotMatch(hostile, /script|javascript:|url\(/i);
  assert.match(hostile, /<math>/);
});

test('stretchy radicals keep the SVG path KaTeX draws them with', () => {
  const clean = sanitizeMathHtml(katex.renderToString('\\sqrt{\\pi}', {
    output: 'htmlAndMathml',
    throwOnError: false,
    trust: false,
  }));
  assert.match(clean, /<svg/);
  assert.match(clean, /<path/);
  assert.doesNotMatch(clean, /<use|xlink:href/i);
});

test('KaTeX cannot emit links because rendering runs with trust disabled', () => {
  const markup = katex.renderToString('\\href{javascript:attack()}{x}', {
    output: 'htmlAndMathml',
    throwOnError: false,
    trust: false,
  });
  // The unsupported command is rendered as literal error text, never as a link.
  assert.match(markup, /\\href/);
  assert.doesNotMatch(sanitizeMathHtml(markup), /<a[\s>]|href=/i);
});
