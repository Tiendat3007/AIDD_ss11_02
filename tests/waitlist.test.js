import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {startTestServer} from './support/app-server.js';

let app;
before(async () => { app = await startTestServer(); });
after(async () => { await app.stop(); });

test('Lô 1: xếp hàng chờ khi phòng đã kín và giữ đúng thứ tự FIFO', async () => {
  assert.equal((await app.book({date: '2099-07-01', owner: 'An', title: 'Họp An'})).status, 201);

  const w1 = await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Bình', title: 'Họp Bình', date: '2099-07-01', startTime: '09:00', endTime: '10:00',
  });
  assert.equal(w1.status, 201);
  assert.equal(w1.body.status, 'waiting');

  const w2 = await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Chi', title: 'Họp Chi', date: '2099-07-01', startTime: '09:00', endTime: '10:00',
  });
  assert.equal(w2.status, 201);

  const list = await app.api('/api/waitlist');
  assert.equal(list.status, 200);
  const titles = list.body.filter((x) => x.date === '2099-07-01').map((x) => x.title);
  assert.deepEqual(titles, ['Họp Bình', 'Họp Chi']);
});

test('Lô 1: từ chối xếp hàng chờ nếu giờ không hợp lệ', async () => {
  const res = await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Dũng', title: 'Lỗi giờ', date: '2099-07-01', startTime: '10:00', endTime: '09:00',
  });
  assert.equal(res.status, 400);
});
