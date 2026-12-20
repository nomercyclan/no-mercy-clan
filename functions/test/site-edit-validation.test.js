const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeOperations } = require('../site-edit-validation');

test('accepts supported, bounded website edits', () => {
  const operations = normalizeOperations([
    { type: 'set_home_copy', value: 'Welcome to NO MERCY.' },
    { type: 'set_requirements', value: ['Age 16+', 'Use the NM tag'] },
    { type: 'set_section_copy', section: 'recruitment', value: 'Apply with your in-game name.' },
    { type: 'add_media_image', url: 'https://res.cloudinary.com/cnvhmlac/image/upload/v1/test.png', title: 'New gallery image' },
    { type: 'edit_announcement', matchTitle: 'Old update', title: 'New update', body: 'Updated clan news.' },
    { type: 'add_tiktok_video', url: 'https://www.tiktok.com/@clan/video/123456?is_from_webapp=1', title: 'Final round' },
  ]);
  assert.equal(operations.length, 6);
  assert.equal(operations[5].url, 'https://www.tiktok.com/@clan/video/123456');
});

test('rejects unauthorized mutation types and invalid media URLs', () => {
  assert.throws(() => normalizeOperations([{ type: 'delete_member', id: 'existing' }]), /not allowed/);
  assert.throws(() => normalizeOperations([
    { type: 'set_wallpaper', value: 'https://example.com/image.jpg' },
  ]), /NO MERCY Cloudinary/);
  assert.throws(() => normalizeOperations([
    { type: 'add_tiktok_video', url: 'https://www.tiktok.com/@clan' },
  ]), /individual public TikTok video URL/);
});

test('rejects oversized or malformed proposal content', () => {
  assert.throws(() => normalizeOperations([
    { type: 'set_home_copy', value: 'x'.repeat(501) },
  ]), /Homepage text/);
  assert.throws(() => normalizeOperations([
    { type: 'set_requirements', value: [] },
  ]), /between 1 and 8/);
  assert.throws(() => normalizeOperations('not-an-array'), /between 1 and 10/);
});
