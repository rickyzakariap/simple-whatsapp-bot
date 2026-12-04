const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createLimiter, createChatQueue } = require('../src/lib/concurrency');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('limiter tidak pernah menjalankan lebih dari batas bersamaan', async () => {
  const limit = createLimiter(2);
  let active = 0;
  let peak = 0;

  const jobs = Array.from({ length: 10 }, (_, index) => limit(async () => {
    active++;
    peak = Math.max(peak, active);
    await sleep(5);
    active--;
    return index;
  }));

  assert.deepEqual(await Promise.all(jobs), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(peak, 2);
});

test('limiter tetap jalan setelah satu pekerjaan gagal', async () => {
  const limit = createLimiter(1);

  await assert.rejects(limit(async () => {
    throw new Error('boom');
  }), /boom/);
  assert.equal(await limit(async () => 'ok'), 'ok');
});

test('antrean per chat menjaga urutan tanpa memblokir chat lain', async () => {
  const enqueue = createChatQueue(createLimiter(4));
  const order = [];

  await Promise.all([
    enqueue('chat-a', async () => {
      order.push('a1');
      await sleep(25);
      order.push('a2');
    }),
    enqueue('chat-a', async () => {
      order.push('a3');
    }),
    enqueue('chat-b', async () => {
      order.push('b1');
    })
  ]);

  assert.deepEqual(order.filter(item => item.startsWith('a')), ['a1', 'a2', 'a3']);
  // Chat b tidak ikut menunggu download lambat di chat a.
  assert.ok(order.indexOf('b1') < order.indexOf('a2'), `urutan tak terduga: ${order}`);
});

test('antrean per chat lanjut walau satu pesan error', async () => {
  const enqueue = createChatQueue(createLimiter(2));

  await assert.rejects(enqueue('chat-x', async () => {
    throw new Error('gagal proses');
  }), /gagal proses/);

  assert.equal(await enqueue('chat-x', async () => 'pesan berikutnya'), 'pesan berikutnya');
});

test('createLimiter menolak batas yang tidak masuk akal', () => {
  assert.throws(() => createLimiter(0), /max/);
  assert.throws(() => createLimiter(1.5), /max/);
});
