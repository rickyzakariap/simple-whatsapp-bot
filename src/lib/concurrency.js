'use strict';

/**
 * Batasi berapa banyak pekerjaan async yang jalan bersamaan.
 *
 * Tanpa batas, satu batch pesan di grup rame bisa menumpuk puluhan proses
 * yt-dlp/ffmpeg sekaligus dan makan memori sampai PM2 restart (700M).
 */
function createLimiter(max = 4) {
  if (!Number.isInteger(max) || max < 1) {
    throw new Error('createLimiter: max harus bilangan bulat >= 1');
  }

  let active = 0;
  const queue = [];

  const pump = () => {
    while (active < max && queue.length > 0) {
      const job = queue.shift();
      active++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          active--;
          pump();
        });
    }
  };

  return function limit(fn) {
    return new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      pump();
    });
  };
}

/**
 * Antrean per chat: pesan dari chat yang sama tetap diproses berurutan
 * (state game/command gak balapan), tapi chat berbeda tetap jalan paralel
 * lewat limiter global.
 */
function createChatQueue(limit) {
  const tails = new Map();

  return function enqueue(key, fn) {
    const previous = tails.get(key) || Promise.resolve();
    const current = previous.then(() => limit(fn));
    // Tail selalu resolved, biar satu pesan yang gagal gak memutus antrean chat itu.
    const tail = current.catch(() => {});
    tails.set(key, tail);
    tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return current;
  };
}

module.exports = { createLimiter, createChatQueue };
