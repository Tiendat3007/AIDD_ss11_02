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

test('Lô 2: hủy lịch tự động đặt cho người chờ đầu tiên theo FIFO', async () => {
  const b1 = await app.book({date: '2099-08-01', owner: 'An', title: 'Slot 1'});
  assert.equal(b1.status, 201);
  const booked = (await app.listBookings()).find((x) => x.title === 'Slot 1');

  await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Bình', title: 'Chờ 1', date: '2099-08-01', startTime: '09:00', endTime: '10:00',
  });
  await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Chi', title: 'Chờ 2', date: '2099-08-01', startTime: '09:00', endTime: '10:00',
  });

  const cancelRes = await app.api(`/api/bookings/${booked.id}/cancel`, 'PATCH', {scope: 'single'});
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.promotedWaitlist.length, 1);
  assert.equal(cancelRes.body.promotedWaitlist[0].title, 'Chờ 1');

  const bookings = await app.listBookings();
  assert.equal(bookings.find((x) => x.title === 'Chờ 1')?.status, 'booked');
  assert.equal(bookings.find((x) => x.title === 'Chờ 2'), undefined);

  const waitlist = (await app.api('/api/waitlist')).body;
  assert.equal(waitlist.find((x) => x.title === 'Chờ 1')?.status, 'promoted');
  assert.equal(waitlist.find((x) => x.title === 'Chờ 2')?.status, 'waiting');
});

test('Lô 2: trùng một phần với lịch khác thì bỏ qua người chờ #1, xét người chờ #2', async () => {
  await app.book({date: '2099-08-02', owner: 'An', title: 'Ca sáng 1', startTime: '09:00', endTime: '10:00'});
  await app.book({date: '2099-08-02', owner: 'Bảo', title: 'Ca sáng 2', startTime: '10:00', endTime: '11:00'});
  const ca1 = (await app.listBookings()).find((x) => x.title === 'Ca sáng 1');

  // Chờ 1 cần 09:30-10:30 (vẫn đụng Ca sáng 2)
  await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Cúc', title: 'Chờ dài', date: '2099-08-02', startTime: '09:30', endTime: '10:30',
  });
  // Chờ 2 cần 09:00-10:00 (vừa khít Ca sáng 1)
  await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Dũng', title: 'Chờ vừa', date: '2099-08-02', startTime: '09:00', endTime: '10:00',
  });

  const cancelRes = await app.api(`/api/bookings/${ca1.id}/cancel`, 'PATCH', {scope: 'single'});
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.promotedWaitlist.length, 1);
  assert.equal(cancelRes.body.promotedWaitlist[0].title, 'Chờ vừa');

  const bookings = await app.listBookings();
  assert.equal(bookings.find((x) => x.title === 'Chờ vừa')?.status, 'booked');
  assert.equal(bookings.find((x) => x.title === 'Chờ dài'), undefined);
});

test('Lô 2: người chờ đã rời hàng chờ không được tự động đặt', async () => {
  await app.book({date: '2099-08-03', owner: 'An', title: 'Lịch gốc'});
  const gốc = (await app.listBookings()).find((x) => x.title === 'Lịch gốc');

  const w1 = await app.api('/api/waitlist', 'POST', {
    roomId: 1, owner: 'Bình', title: 'Đã bỏ', date: '2099-08-03', startTime: '09:00', endTime: '10:00',
  });
  const leaveRes = await app.api(`/api/waitlist/${w1.body.id}/cancel`, 'PATCH');
  assert.equal(leaveRes.status, 200);
  assert.equal(leaveRes.body.status, 'cancelled');

  const cancelRes = await app.api(`/api/bookings/${gốc.id}/cancel`, 'PATCH', {scope: 'single'});
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.promotedWaitlist.length, 0);
  assert.equal((await app.listBookings()).find((x) => x.title === 'Đã bỏ'), undefined);
});
