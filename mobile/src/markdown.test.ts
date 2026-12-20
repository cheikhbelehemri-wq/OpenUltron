import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markdownToPlain, parseMarkdown } from './markdown.ts';

test('paragraphs, headings, lists and code blocks are read apart', () => {
  const blocks = parseMarkdown('# Title\n\nHello there\nsecond line\n\n- one\n- two\n\n1. first\n2. second\n\n```js\nconst a = 1;\n```\n');
  assert.deepEqual(blocks[0], { type: 'heading', text: 'Title' });
  assert.deepEqual(blocks[1], { type: 'paragraph', text: 'Hello there\nsecond line' });
  assert.deepEqual(blocks[2], { type: 'list', ordered: false, items: ['one', 'two'] });
  assert.deepEqual(blocks[3], { type: 'list', ordered: true, items: ['first', 'second'] });
  assert.deepEqual(blocks[4], { type: 'code', lang: 'js', code: 'const a = 1;' });
});

test('arabic mixed with english stays intact', () => {
  const blocks = parseMarkdown('مرحبا\n\n- اسمي Ultron\n- القائمة الثانية');
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[1].type, 'list');
  assert.equal(blocks[1].type === 'list' && blocks[1].items[0], 'اسمي Ultron');
});

test('an unclosed code fence still shows its code', () => {
  const blocks = parseMarkdown('```py\nprint(1)\n');
  assert.deepEqual(blocks, [{ type: 'code', lang: 'py', code: 'print(1)' }]);
});

test('plain text for copying and speech drops markers', () => {
  const plain = markdownToPlain('# Hi\n\n- a\n\n```\ncode\n```');
  assert.match(plain, /Hi/);
  assert.match(plain, /• a/);
  assert.match(plain, /code/);
  assert.ok(!plain.includes('#'));
});
