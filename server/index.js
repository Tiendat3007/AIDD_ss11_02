import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateWeeklyDates} from '../src/date.js';
import {db} from './db.js';

const distDir = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const port = Number(process.env.PORT) || 5191;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const sendStatic = (response, filePath, headOnly) => {
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = readFileSync(filePath);
  response.writeHead(200, {
    'content-type': contentType,
    'content-length': content.length,
  });
  response.end(headOnly ? undefined : content);
};

const serveFrontend = (request, response, pathname) => {
  const headOnly = request.method === 'HEAD';
  const cleanPath = decodeURIComponent(pathname).replace(/^\/+/, '');
  const targetPath = resolve(distDir, cleanPath || 'index.html');

  if (targetPath !== distDir && !targetPath.startsWith(`${distDir}${sep}`)) {
    response.writeHead(403, {'content-type': 'text/plain; charset=utf-8'});
    return response.end('Forbidden');
  }

  if (existsSync(targetPath) && statSync(targetPath).isFile()) {
    return sendStatic(response, targetPath, headOnly);
  }

  if (!extname(pathname)) {
    const indexPath = join(distDir, 'index.html');
    if (existsSync(indexPath)) {
      return sendStatic(response, indexPath, headOnly);
    }
  }

  response.writeHead(404, {'content-type': 'text/plain; charset=utf-8'});
  return response.end('Not found');
};

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'GET' && url.pathname === '/api/health') {
    return send(response, 200, {ok: true});
  }
  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const date = url.searchParams.get('date');
    const rooms = db.prepare('SELECT * FROM rooms ORDER BY id').all();
    if (!date) return send(response, 200, rooms);

    const slotStmt = db.prepare(
      "SELECT start_time AS startTime, end_time AS endTime FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' ORDER BY start_time ASC",
    );
    const enriched = rooms.map((room) => ({...room, bookedSlots: slotStmt.all(room.id, date)}));
    return send(response, 200, enriched);
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `
      SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title, b.date,
             b.start_time AS startTime, b.end_time AS endTime, b.status, b.series_id AS seriesId
      FROM bookings b
      JOIN rooms r ON r.id = b.room_id
    `;
    const rows = owner
      ? db.prepare(`${baseQuery} WHERE b.owner = ? ORDER BY b.date ASC, b.start_time ASC, b.id ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC, b.id ASC`).all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const {
      roomId,
      owner,
      title,
      date,
      startTime,
      endTime,
      repeatWeekly = false,
      weeks,
      skipConflicts = false,
    } = JSON.parse(raw);

    const isValidDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
    if (!roomId || !owner || !title || !isValidDate || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }

    const clashStmt = db.prepare(
      "SELECT id FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' AND start_time < ? AND end_time > ?",
    );

    if (!repeatWeekly) {
      const clash = clashStmt.get(roomId, date, endTime, startTime);
      if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
      db.prepare("INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?, 'booked')").run(
        roomId, owner, title, date, startTime, endTime,
      );
      return send(response, 201, {ok: true});
    }

    if (!Number.isInteger(weeks) || weeks < 2 || weeks > 12) {
      return send(response, 400, {error: 'Số tuần lặp phải là số nguyên từ 2 đến 12'});
    }

    const candidateDates = generateWeeklyDates(date, weeks);
    const conflictDates = [];
    const availableDates = [];
    for (const candidateDate of candidateDates) {
      if (clashStmt.get(roomId, candidateDate, endTime, startTime)) {
        conflictDates.push(candidateDate);
      } else {
        availableDates.push(candidateDate);
      }
    }

    if (availableDates.length === 0) {
      return send(response, 409, {error: 'Tất cả các tuần được chọn đều đã có lịch đặt'});
    }

    if (conflictDates.length > 0 && !skipConflicts) {
      return send(response, 409, {
        error: 'Một số tuần đã có lịch đặt',
        partialConflict: true,
        conflictDates,
        availableDates,
      });
    }

    const seriesId = randomUUID();
    const insertStmt = db.prepare(
      "INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status, series_id) VALUES (?, ?, ?, ?, ?, ?, 'booked', ?)",
    );
    db.exec('BEGIN');
    try {
      for (const availableDate of availableDates) {
        insertStmt.run(roomId, owner, title, availableDate, startTime, endTime, seriesId);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    return send(response, 201, {
      ok: true,
      createdCount: availableDates.length,
      seriesId,
      dates: availableDates,
    });
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if ((request.method === 'PATCH' || request.method === 'POST') && cancelMatch) {
    const bookingId = Number(cancelMatch[1]);
    let raw = '';
    for await (const chunk of request) raw += chunk;
    let scope = 'single';
    if (raw.trim()) {
      const parsed = JSON.parse(raw);
      if (parsed?.scope === 'following') scope = 'following';
    }

    const existing = db.prepare('SELECT id, status, series_id AS seriesId, date FROM bookings WHERE id = ?').get(bookingId);
    if (!existing) return send(response, 404, {error: 'Không tìm thấy lịch đặt'});

    let cancelledIds = [];
    if (scope === 'following' && existing.seriesId) {
      cancelledIds = db
        .prepare("SELECT id FROM bookings WHERE series_id = ? AND date >= ? AND status = 'booked' ORDER BY date ASC, id ASC")
        .all(existing.seriesId, existing.date)
        .map((row) => row.id);
      if (cancelledIds.length > 0) {
        db.prepare("UPDATE bookings SET status = 'cancelled' WHERE series_id = ? AND date >= ? AND status = 'booked'").run(
          existing.seriesId,
          existing.date,
        );
      }
    } else {
      if (existing.status === 'booked') {
        db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bookingId);
        cancelledIds = [bookingId];
      }
    }

    const promotedWaitlist = [];
    if (cancelledIds.length > 0) {
      const placeholders = cancelledIds.map(() => '?').join(', ');
      const affectedSlots = db
        .prepare(`SELECT DISTINCT room_id AS roomId, date FROM bookings WHERE id IN (${placeholders})`)
        .all(...cancelledIds);

      for (const slot of affectedSlots) {
        const waitingRows = db
          .prepare("SELECT * FROM waitlist WHERE room_id = ? AND date = ? AND status = 'waiting' ORDER BY id ASC")
          .all(slot.roomId, slot.date);

        for (const w of waitingRows) {
          const conflict = db
            .prepare(
              "SELECT id FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' AND start_time < ? AND end_time > ? LIMIT 1",
            )
            .get(w.room_id, w.date, w.end_time, w.start_time);

          if (!conflict) {
            db.prepare(
              "INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?, 'booked')",
            ).run(w.room_id, w.owner, w.title, w.date, w.start_time, w.end_time);
            db.prepare("UPDATE waitlist SET status = 'promoted' WHERE id = ?").run(w.id);
            promotedWaitlist.push({
              id: w.id,
              roomId: w.room_id,
              owner: w.owner,
              title: w.title,
              date: w.date,
              startTime: w.start_time,
              endTime: w.end_time,
            });
          }
        }
      }
    }

    return send(response, 200, {ok: true, id: bookingId, status: 'cancelled', cancelledIds, promotedWaitlist});
  }

  const cancelWaitlistMatch = url.pathname.match(/^\/api\/waitlist\/(\d+)\/cancel$/);
  if ((request.method === 'PATCH' || request.method === 'POST') && cancelWaitlistMatch) {
    const waitlistId = Number(cancelWaitlistMatch[1]);
    const existing = db.prepare('SELECT id, status FROM waitlist WHERE id = ?').get(waitlistId);
    if (!existing) return send(response, 404, {error: 'Không tìm thấy dòng chờ'});
    if (existing.status === 'waiting') {
      db.prepare("UPDATE waitlist SET status = 'cancelled' WHERE id = ?").run(waitlistId);
    }
    return send(response, 200, {ok: true, id: waitlistId, status: 'cancelled'});
  }

  if (request.method === 'GET' && url.pathname === '/api/waitlist') {
    const rows = db.prepare(`
      SELECT w.id, w.room_id AS roomId, r.name AS roomName, w.owner, w.title, w.date,
             w.start_time AS startTime, w.end_time AS endTime, w.status, w.created_at AS createdAt
      FROM waitlist w
      JOIN rooms r ON r.id = w.room_id
      ORDER BY w.id ASC
    `).all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/waitlist') {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const {roomId, owner, title, date, startTime, endTime} = JSON.parse(raw || '{}');
    if (!roomId || !owner?.trim() || !title?.trim() || !date || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin xếp hàng chờ không hợp lệ'});
    }
    const info = db.prepare(
      'INSERT INTO waitlist (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(Number(roomId), owner.trim(), title.trim(), date, startTime, endTime);
    const created = db.prepare(`
      SELECT w.id, w.room_id AS roomId, r.name AS roomName, w.owner, w.title, w.date,
             w.start_time AS startTime, w.end_time AS endTime, w.status, w.created_at AS createdAt
      FROM waitlist w
      JOIN rooms r ON r.id = w.room_id
      WHERE w.id = ?
    `).get(info.lastInsertRowid);
    return send(response, 201, created);
  }

  if (url.pathname.startsWith('/api/')) {
    return send(response, 404, {error: 'Không tìm thấy'});
  }
  if (request.method === 'GET' || request.method === 'HEAD') {
    try {
      return serveFrontend(request, response, url.pathname);
    } catch {
      response.writeHead(400, {'content-type': 'text/plain; charset=utf-8'});
      return response.end('Bad request');
    }
  }
  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(port, () => console.log(`App listening on port ${port}`));
