import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Download, FileText, Receipt, Wallet } from 'lucide-react';
import { api, money } from '../lib/api.js';

const pad = n => String(n).padStart(2, '0');
const dateNow = () => {
  const date = new Date();
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
};
const methods = { cash: 'Tiền mặt', 'bank-transfer': 'Chuyển khoản', counter: 'Tại quầy' };

export default function ReportsDashboard({ refreshKey }) {
  const [period, setPeriod] = useState('day');
  const [date, setDate] = useState(dateNow);
  const [month, setMonth] = useState(() => dateNow().slice(0, 7));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [quarter, setQuarter] = useState(() => Math.floor(new Date().getMonth() / 3) + 1);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const params = useMemo(() => {
    const values = new URLSearchParams({ period });
    if (period === 'day') values.set('date', date);
    if (period === 'month') values.set('month', month);
    if (period === 'quarter') {
      values.set('year', String(year));
      values.set('quarter', String(quarter));
    }
    return values.toString();
  }, [period, date, month, year, quarter]);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    api('/api/admin/reports?' + params)
      .then(result => { if (active) setData(result); })
      .catch(err => { if (active) { setData(null); setError(err.message); } })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [params, refreshKey]);

  const download = async () => {
    if (!data || exporting) return;
    setExporting(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const base = import.meta.env.VITE_API_URL || '';
      const response = await fetch(base + '/api/admin/reports/export?' + params, {
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.message || 'Không thể xuất báo cáo');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'bao-cao-doanh-thu-' + (data.period?.key || 'thong-ke') + '.csv';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) { setError(err.message); }
    finally { setExporting(false); }
  };

  const summary = data?.summary || {};
  const maxRevenue = Math.max(1, ...(data?.daily || []).map(point => point.revenue));
  return <section className="reports-dashboard" id="printable-sales-report">
    <div className="report-filter-card">
      <div className="report-filter-title"><div><span className="eyebrow">THỐNG KÊ DOANH THU</span><h2>{data?.period?.label || 'Báo cáo bán hàng'}</h2></div>
        <small>Đơn đã thanh toán · Giờ Việt Nam (UTC+7)</small></div>
      <div className="report-filter-row">
        <label>Kiểu báo cáo<select value={period} onChange={event => setPeriod(event.target.value)}>
          <option value="day">Theo ngày</option><option value="month">Theo tháng</option><option value="quarter">Theo quý</option>
        </select></label>
        {period === 'day' && <label>Chọn ngày<input aria-label="Chọn ngày báo cáo" type="date" value={date} onChange={event => setDate(event.target.value)}/></label>}
        {period === 'month' && <label>Chọn tháng<input aria-label="Chọn tháng báo cáo" type="month" value={month} onChange={event => setMonth(event.target.value)}/></label>}
        {period === 'quarter' && <>
          <label>Năm<input aria-label="Năm báo cáo" type="number" min="2000" max="2100" value={year} onChange={event => setYear(event.target.value)}/></label>
          <label>Quý<select value={quarter} onChange={event => setQuarter(Number(event.target.value))}>
            <option value={1}>Quý 1 (1–3)</option><option value={2}>Quý 2 (4–6)</option>
            <option value={3}>Quý 3 (7–9)</option><option value={4}>Quý 4 (10–12)</option>
          </select></label>
        </>}
        <div className="report-export-actions">
          <button type="button" className="primary-button compact-button" disabled={!data || exporting || busy} onClick={download}>
            <Download size={16}/>{exporting ? 'Đang xuất...' : 'Xuất Excel (CSV)'}
          </button>
          <button type="button" className="secondary-button" disabled={!data || busy} onClick={() => window.print()}>
            <FileText size={16}/> In / Lưu PDF
          </button>
        </div>
      </div>
    </div>
    {error && <p className="payment-error">{error}</p>}
    {busy && <p className="directory-description">Đang tính doanh thu từ MongoDB...</p>}
    {!busy && data && <>
      <div className="report-kpis">
        <article><Wallet/><span>Doanh thu {period === 'day' ? 'trong ngày' : period === 'month' ? 'trong tháng' : 'trong quý'}</span><strong>{money(summary.revenue || 0)}</strong></article>
        <article><Receipt/><span>Đơn đã thanh toán</span><strong>{summary.orders || 0}</strong></article>
        <article><BarChart3/><span>Trung bình mỗi đơn</span><strong>{money(summary.averageOrder || 0)}</strong></article>
        <article><CalendarDays/><span>Giảm giá đã áp dụng</span><strong>{money(summary.discounts || 0)}</strong></article>
      </div>
      <div className="report-chart">
        <div className="report-section-head"><h3>Biến động doanh thu</h3><span>{period === 'day' ? 'Theo giờ' : period === 'month' ? 'Theo ngày' : 'Theo tháng'}</span></div>
        {(data.daily || []).length ? <div className="report-bar-scroll"><div className="report-bars">
          {data.daily.map(point => <div className="report-bar-cell" key={point._id}>
            <div className="report-bar-value">{money(point.revenue)}</div>
            <div className="report-bar-track"><div className="report-bar-fill" style={{ height: Math.max(4, 100 * point.revenue / maxRevenue) + '%' }}/></div>
            <div className="report-bar-label">{point._id}</div>
          </div>)}
        </div></div> : <p className="directory-empty">Chưa có đơn hàng được thanh toán trong kỳ đã chọn.</p>}
      </div>
      <div className="report-grid">
        <div className="admin-table-wrap report-table"><h2>Món bán chạy</h2><table><thead><tr>
          <th>Món</th><th>Số lượng</th><th>Doanh thu trước giảm</th>
        </tr></thead><tbody>{(data.topFoods || []).map(item => <tr key={item._id}>
          <td>{item.name}</td><td>{item.quantity}</td><td>{money(item.grossRevenue)}</td>
        </tr>)}</tbody></table>
          {!data.topFoods?.length && <p className="directory-empty">Chưa có dữ liệu.</p>}
        </div>
        <div className="admin-table-wrap report-table"><h2>Phương thức thanh toán</h2><table><thead><tr>
          <th>Phương thức</th><th>Số đơn</th><th>Doanh thu</th>
        </tr></thead><tbody>{(data.methods || []).map(item => <tr key={item._id || 'unknown'}>
          <td>{methods[item._id] || 'Chưa xác định'}</td><td>{item.count}</td><td>{money(item.revenue)}</td>
        </tr>)}</tbody></table>
          {!data.methods?.length && <p className="directory-empty">Chưa có dữ liệu.</p>}
        </div>
      </div>
      <div className="admin-table-wrap report-table"><h2>Đơn hàng thanh toán gần nhất trong kỳ</h2>
        <table><thead><tr><th>Mã đơn</th><th>Thời gian thanh toán</th><th>Bàn</th><th>Phương thức</th><th>Doanh thu</th></tr></thead>
          <tbody>{(data.recentOrders || []).map((item, index) => <tr key={item.orderCode + index}>
            <td><b>{item.orderCode}</b></td>
            <td>{new Date(item.effectivePaidAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td>
            <td>{item.tableNumber || 'Mang về'}</td><td>{methods[item.paymentMethod] || 'Tại quầy'}</td><td>{money(item.totalAmount)}</td>
          </tr>)}</tbody></table>
        {!data.recentOrders?.length && <p className="directory-empty">Không có đơn trong khoảng thời gian này.</p>}
      </div>
      {summary.legacyOrders > 0 && <p className="report-note">Có {summary.legacyOrders} đơn dữ liệu cũ thiếu thời điểm thu tiền; các đơn này được phân bổ theo ngày tạo đơn, không phải ngày thu tiền thực tế.</p>}
      <p className="report-note">{data.note} Dữ liệu xuất file CSV gồm toàn bộ đơn đã thanh toán trong kỳ, không giới hạn ở 30 đơn hiển thị.</p>
    </>}
  </section>;
}
