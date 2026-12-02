import { CheckCircle2, ChefHat, Clock3, Coffee, Flame } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { api } from '../lib/api.js';

const columns = [
  { status: 'confirmed', title: 'Chờ chế biến', icon: Clock3 },
  { status: 'preparing', title: 'Đang thực hiện', icon: Flame },
  { status: 'ready', title: 'Sẵn sàng phục vụ', icon: CheckCircle2 }
];

// One ticket per ITEM, not per order: the kitchen never sees drink lines,
// and the bar never sees food lines, including when they share one order.
export default function KitchenPage({ station = 'kitchen' }) {
  const { user, authReady, notify } = useApp();
  const [orders, setOrders] = useState([]);
  const isBar = station === 'bar';
  const stationRole = isBar ? 'bar' : 'kitchen';
  const allowed = Boolean(user && ['admin', stationRole].includes(user.role));
  const title = isBar ? 'Quầy nước' : 'Bếp';
  const Icon = isBar ? Coffee : ChefHat;
  const load = async () => {
    const response = await api('/api/orders/queue?station=' + station);
    setOrders(response.orders || []);
  };
  useEffect(() => {
    if (!allowed) return;
    load().catch(error => notify(error.message));
    const timer = setInterval(() => load().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, [allowed, station]);
  const tickets = useMemo(() => orders.flatMap(order =>
    order.items.map(item => ({ ...item, orderId: order._id, code: order.orderCode,
      table: order.tableNumber || 'Mang về', priority: order.priority, note: order.note,
      createdAt: order.createdAt }))
  ), [orders]);

  if (!authReady) return <div className="empty">Đang xác thực...</div>;
  if (!allowed) return <Navigate to="/" replace />;

  const update = async (ticket, status) => {
    try {
      await api('/api/orders/' + ticket.orderId + '/items/' + ticket.index + '/status', {
        method: 'PATCH', body: JSON.stringify({ status })
      });
      await load();
      notify('Đã cập nhật ' + (isBar ? 'đồ uống tại quầy nước' : 'món ăn tại bếp'));
    } catch (error) {
      notify(error.message);
      await load().catch(() => {});
    }
  };

  return <section className="kitchen-page">
    <div className="kitchen-header"><div><Icon size={32}/><div>
      <span>{isBar ? 'QUẦY NƯỚC' : 'BẾP NHÀ'}</span>
      <h1>{isBar ? 'Pha chế & chuẩn bị đồ uống' : 'Màn hình chế biến món ăn'}</h1>
    </div></div><small>Tự động cập nhật mỗi 10 giây · {tickets.length} dòng món</small></div>
    <p className="station-note">{isBar
      ? 'Chỉ hiển thị món thuộc danh mục Đồ uống/Bia. Món ăn được chuyển sang Bếp.'
      : 'Chỉ hiển thị món thuộc danh mục Món ăn. Nước uống không chuyển vào Bếp.'}</p>
    <div className="kitchen-board">{columns.map(column => {
      const ColumnIcon = column.icon;
      const grouped = tickets.filter(item => item.prepStatus === column.status)
        .sort((a, b) => Number(b.priority === 'urgent') - Number(a.priority === 'urgent'));
      return <section className={'kitchen-column ' + column.status} key={column.status}>
        <h2><ColumnIcon/>{column.title}<b>{grouped.length}</b></h2><div>
          {grouped.map(item => <article className="kitchen-ticket" key={item.orderId + '-' + item.index}>
            <header><strong>{item.code}{item.priority === 'urgent' &&
              <span className="kitchen-urgent"> · ƯU TIÊN</span>}</strong><span>{item.table}</span></header>
            <small>{new Date(item.createdAt).toLocaleTimeString('vi-VN')}</small>
            <ul><li><b>{item.quantity}×</b><span>{item.name}{item.note && <em>{item.note}</em>}</span></li></ul>
            {item.note && <p>Ghi chú đơn: {item.note}</p>}
            {column.status === 'confirmed' && <button onClick={() => update(item, 'preparing')}>
              {isBar ? 'Bắt đầu pha chế' : 'Bắt đầu chế biến'}</button>}
            {column.status === 'preparing' && <button onClick={() => update(item, 'ready')}>
              {isBar ? 'Đã pha chế xong' : 'Đã hoàn thành món'}</button>}
          </article>)}
          {grouped.length === 0 && <p className="station-empty">Không có món đang ở trạng thái này</p>}
        </div>
      </section>;
    })}</div>
  </section>;
}
