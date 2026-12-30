import {useEffect, useState} from 'react';
import {formatDateVN} from './date.js';

const STATUS_LABELS = {
  waiting: 'Đang chờ',
  promoted: 'Đã tự động đặt',
  cancelled: 'Đã rời hàng chờ',
};

export default function WaitlistView() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadWaitlist = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/waitlist');
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWaitlist();
  }, []);

  const handleLeave = async (id) => {
    await fetch(`/api/waitlist/${id}/cancel`, {method: 'PATCH'});
    await loadWaitlist();
  };

  return (
    <section className="panel">
      <h1>Danh sách chờ</h1>
      {loading ? (
        <p>Đang tải...</p>
      ) : items.length === 0 ? (
        <p>Chưa có ai trong danh sách chờ.</p>
      ) : (
        <div className="booking-list">
          {items.map((item, index) => (
            <article key={item.id} className="booking-card">
              <div>
                <strong>#{index + 1} · {item.title}</strong>
                <div className="meta">
                  {item.roomName} · {formatDateVN(item.date)} · {item.startTime}–{item.endTime} · {item.owner}
                </div>
                <div className="meta">Trạng thái: {STATUS_LABELS[item.status] || item.status}</div>
              </div>
              {item.status === 'waiting' && (
                <button type="button" className="btn-secondary" onClick={() => handleLeave(item.id)}>
                  Rời hàng chờ
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
