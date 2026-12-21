import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACH_MESSAGES, MAX_ATTACHMENTS, MAX_IMAGE_BYTES, MAX_TEXT_CHARS, addAttachment, buildUserMessage, displayText, kindOf, supportsImages, type Attachment } from './attachments.ts';

test('file kinds come from the MIME type or the name', () => {
  assert.equal(kindOf('photo.JPG', ''), 'image');
  assert.equal(kindOf('x', 'image/png'), 'image');
  assert.equal(kindOf('report.pdf', ''), 'pdf');
  assert.equal(kindOf('x', 'application/pdf'), 'pdf');
  assert.equal(kindOf('notes.md'), 'text');
  assert.equal(kindOf('data', 'application/json'), 'text');
  assert.equal(kindOf('app.tsx'), 'text');
  assert.equal(kindOf('archive.zip', 'application/zip'), 'other');
});

test('only images the model can see are passed as image input', () => {
  assert.equal(supportsImages({ service: 'openrouter', model: 'any' }), true);
  assert.equal(supportsImages({ service: 'other', model: 'local' }), true);
  assert.equal(supportsImages({ service: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' }), false);
  assert.equal(supportsImages({ service: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }), true);
});

test('text files are redacted, capped and marked when cut', () => {
  const long = `My password is hunter2.\n${'a'.repeat(MAX_TEXT_CHARS + 50)}`;
  const r = addAttachment([], { name: 'notes.txt', mime: 'text/plain', size: 30000, text: long });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.attachment.kind, 'text');
  assert.ok(!r.attachment.text!.includes('hunter2'));
  assert.ok(r.attachment.text!.includes('[hidden]'));
  assert.equal(r.attachment.text!.length, MAX_TEXT_CHARS);
  assert.equal(r.attachment.truncated, true);
  assert.equal(r.attachment.chars, MAX_TEXT_CHARS);
});

test('PDF, unsupported, binary and empty files get clear messages', () => {
  const pdf = addAttachment([], { name: 'book.pdf', mime: 'application/pdf', size: 1000 });
  assert.equal(pdf.ok, false);
  if (!pdf.ok) assert.equal(pdf.message, ATTACH_MESSAGES.pdf);
  const zip = addAttachment([], { name: 'a.zip', mime: 'application/zip', size: 100 });
  assert.equal(!zip.ok && zip.message, ATTACH_MESSAGES.unsupported);
  const bin = addAttachment([], { name: 'a.txt', mime: 'text/plain', text: 'x\u0000y', binary: true });
  assert.equal(!bin.ok && bin.message, ATTACH_MESSAGES.binary);
  assert.equal(addAttachment([], { name: 'a.txt', text: '   \n' }).ok, false);
  assert.equal(addAttachment([], { name: 'a.txt' }).ok, false);
});

test('images must be small enough after shrinking', () => {
  const big = addAttachment([], { name: 'big.jpg', mime: 'image/jpeg', size: MAX_IMAGE_BYTES + 1, base64: 'AAAA' });
  assert.equal(!big.ok && big.message, ATTACH_MESSAGES.imageBig);
  const lie = addAttachment([], { name: 'lie.jpg', mime: 'image/jpeg', size: 100, base64: 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES + 10) / 3) * 4) });
  assert.equal(!lie.ok && lie.message, ATTACH_MESSAGES.imageBig);
  const ok = addAttachment([], { name: 'photo.jpg', mime: 'image/jpeg', size: 120000, base64: 'AAAA', width: 800, height: 600 });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.attachment.kind, 'image');
    assert.equal(ok.attachment.mime, 'image/jpeg');
    assert.equal(ok.attachment.width, 800);
  }
  assert.equal(addAttachment([], { name: 'broken.jpg', mime: 'image/jpeg', size: 10 }).ok, false);
});

test('no more than the limit of attachments in one message', () => {
  const list: Attachment[] = [];
  for (let i = 0; i < MAX_ATTACHMENTS; i++) {
    const r = addAttachment(list, { name: `f${i}.txt`, text: `file ${i}` });
    assert.equal(r.ok, true);
    if (r.ok) list.push(r.attachment);
  }
  const more = addAttachment(list, { name: 'f4.txt', text: 'more' });
  assert.equal(!more.ok && more.message, ATTACH_MESSAGES.limit);
});

test('text attachments go in the text with a file name; names are redacted', () => {
  const r = addAttachment([], { name: 'sk-ABCDEFGHIJKLMNOPQRSTUVWXYZ.txt', text: 'hello world' }, 1);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const built = buildUserMessage('Summarise this', [r.attachment], false);
  assert.equal(built.content, built.plain);
  assert.match(built.plain, /Attached file: \[hidden\]\.txt/);
  assert.match(built.plain, /```\nhello world\n```/);
  assert.match(built.display, /\[Attached: \[hidden\]\.txt\]/);
  assert.equal(built.note, '');
});

test('images become image input for models that can see, and a clear note for those that cannot', () => {
  const img = addAttachment([], { name: 'cat.png', mime: 'image/jpeg', size: 2048, base64: 'AAAA', width: 64, height: 64 }, 1);
  assert.equal(img.ok, true);
  if (!img.ok) return;
  const seen = buildUserMessage('What is this?', [img.attachment], true);
  assert.ok(Array.isArray(seen.content));
  if (Array.isArray(seen.content)) {
    assert.equal(seen.content[0].type, 'text');
    assert.equal(seen.content[1].type, 'image_url');
    assert.ok(seen.content[1].type === 'image_url' && seen.content[1].image_url.url.startsWith('data:image/jpeg;base64,AAAA'));
  }
  assert.equal(seen.note, '');
  const blind = buildUserMessage('What is this?', [img.attachment], false);
  assert.equal(typeof blind.content, 'string');
  assert.match(String(blind.content), /You cannot see images with this model/);
  assert.match(String(blind.content), /64×64, 2 KB/);
  assert.match(blind.note, /can’t see images/);
});

test('display text shows the message text and the attachment names', () => {
  const r = addAttachment([], { name: 'notes.txt', text: 'abc' }, 1);
  if (!r.ok) return;
  assert.equal(displayText('Hi', [r.attachment]), 'Hi\n[Attached: notes.txt]');
  assert.equal(displayText('  ', [r.attachment]), '[Attached: notes.txt]');
});
