import { Order } from '../models/Order.js';
import { AppError } from '../utils/errors.js';

const ZONE = 'Asia/Ho_Chi_Minh';
const HOUR = 3600000;
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
});

export function localToday(now = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now)
    .filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function selectSalesPeriod(query = {}, now = new Date()) {
  const period = query.period || 'day';
  if (!['day', 'month', 'quarter'].includes(period)) throw new AppError(400, 'Kỳ báo cáo không hợp lệ');
  const today = localToday(now);
  const [todayYear, todayMonth] = today.split('-').map(Number);
  let year, month, day, label, key;
  if (period === 'day') {
    const value = query.date || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(400, 'Ngày cần có dạng YYYY-MM-DD');
    [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new AppError(400, 'Ngày báo cáo không tồn tại');
    }
    label = 'Ngày ' + String(day).padStart(2, '0') + '/' + String(month).padStart(2, '0') + '/' + year;
    key = value;
  } else if (period === 'month') {
    const value = query.month || (today.slice(0, 7));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new AppError(400, 'Tháng cần có dạng YYYY-MM');
    [year, month] = value.split('-').map(Number);
    day = 1;
    key = value;
    label = 'Tháng ' + month + '/' + year;
  } else {
    year = query.year ? Number(query.year) : todayYear;
    const quarter = query.quarter ? Number(query.quarter) : Math.floor((todayMonth - 1) / 3) + 1;
    if (!Number.isInteger(year) || year < 2000 || year > 2100 ||
      !Number.isInteger(quarter) || quarter < 1 || quarter > 4) {
      throw new AppError(400, 'Quý hoặc năm báo cáo không hợp lệ');
    }
    month = (quarter - 1) * 3 + 1;
    day = 1;
    key = String(year) + '-Q' + quarter;
    label = 'Quý ' + quarter + '/' + year;
  }
  if (year < 2000 || year > 2100) throw new AppError(400, 'Năm báo cáo không hợp lệ');
  // Vietnam never observes daylight saving time. Work in +07:00 boundaries,
  // not server or browser timezone, and use an exclusive end bound.
  const from = new Date(Date.UTC(year, month - 1, day) - 7 * HOUR);
  const to = period === 'day' ? new Date(Date.UTC(year, month - 1, day + 1) - 7 * HOUR)
    : period === 'month' ? new Date(Date.UTC(year, month, 1) - 7 * HOUR)
      : new Date(Date.UTC(year, month + 2, 1) - 7 * HOUR);
  const bucketFormat = period === 'day' ? '%H:00' : period === 'month' ? '%d/%m' : '%Y-%m';
  return { period, key, label, from, to, timezone: ZONE, bucketFormat };
}

export function paidOrderStages(selection) {
  return [
    { $match: { paymentStatus: 'paid', status: { $ne: 'cancelled' } } },
    // Existing seeded paid orders may predate paidAt. Such legacy records fall
    // back to createdAt and should be disclosed, not silently omitted.
    { $addFields: { effectivePaidAt: { $ifNull: ['$paidAt', '$createdAt'] } } },
    { $match: { effectivePaidAt: { $gte: selection.from, $lt: selection.to } } }
  ];
}

export async function buildSalesReport(selection) {
  const stages = paidOrderStages(selection);
  const [summary, daily, topFoods, methods, recentOrders] = await Promise.all([
    Order.aggregate([...stages, { $group: {
      _id: null, revenue: { $sum: '$totalAmount' }, orders: { $sum: 1 },
      averageOrder: { $avg: '$totalAmount' }, discounts: { $sum: '$discountAmount' },
      legacyOrders: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$paidAt', null] }, null] }, 1, 0] } }
    } }]),
    Order.aggregate([...stages, { $group: {
      _id: { $dateToString: { format: selection.bucketFormat, date: '$effectivePaidAt', timezone: ZONE } },
      revenue: { $sum: '$totalAmount' }, orders: { $sum: 1 }
    } }, { $sort: { _id: 1 } }]),
    Order.aggregate([...stages, { $unwind: '$items' }, { $group: {
      _id: '$items.food', name: { $first: '$items.name' },
      quantity: { $sum: '$items.quantity' },
      grossRevenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } }
    } }, { $sort: { quantity: -1 } }, { $limit: 10 }]),
    Order.aggregate([...stages, { $group: {
      _id: '$paymentMethod', count: { $sum: 1 }, revenue: { $sum: '$totalAmount' }
    } }, { $sort: { revenue: -1 } }]),
    Order.aggregate([...stages, { $sort: { effectivePaidAt: -1 } }, { $limit: 30 },
      { $project: { _id: 0, orderCode: 1, totalAmount: 1, paymentMethod: 1,
        tableNumber: 1, effectivePaidAt: 1 } }])
  ]);
  return {
    period: { kind: selection.period, key: selection.key, label: selection.label,
      from: selection.from.toISOString(), toExclusive: selection.to.toISOString(), timezone: ZONE },
    summary: summary[0] || { revenue: 0, orders: 0, averageOrder: 0, discounts: 0, legacyOrders: 0 },
    daily, topFoods, methods, recentOrders,
    // Unpaid/refunded orders are excluded. Legacy seeded paid orders without
    // paidAt use createdAt; do not claim that fallback is actual payment time.
    note: 'Doanh thu dựa trên đơn đã thanh toán (paidAt). Đơn dữ liệu cũ thiếu paidAt được thống kê theo ngày tạo đơn.'
  };
}

export function csvCell(value) {
  let str = String(value ?? '');
  if (/^[\s]*[=+@\-]/.test(str)) str = "'" + str;
  return '"' + str.replaceAll('"', '""').replaceAll('\r', ' ').replaceAll('\n', ' ') + '"';
}

export function csvRow(values) {
  return values.map(csvCell).join(',') + '\r\n';
}

export async function writeSalesCsv(res, selection) {
  const report = await buildSalesReport(selection);
  res.status(200);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="bao-cao-doanh-thu-' + selection.key + '.csv"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.write('\uFEFF');
  for (const row of [
    ['BÁO CÁO DOANH THU QUÁN ĂN'],
    ['Kỳ báo cáo', report.period.label],
    ['Múi giờ', 'Asia/Ho_Chi_Minh'],
    ['Tổng doanh thu (VND)', report.summary.revenue],
    ['Số đơn đã thanh toán', report.summary.orders],
    ['Trung bình mỗi đơn (VND)', Math.round(report.summary.averageOrder)],
    ['Giảm giá (VND)', report.summary.discounts],
    ['Đơn cũ chưa ghi ngày thanh toán', report.summary.legacyOrders],
    [],
    ['Ngày/Giờ', 'Số đơn', 'Doanh thu (VND)'],
    ...report.daily.map(item => [item._id, item.orders, item.revenue]),
    [], ['Phương thức', 'Số đơn', 'Doanh thu (VND)'],
    ...report.methods.map(item => [item._id || 'Chưa rõ', item.count, item.revenue]),
    [], ['Món bán chạy', 'Số lượng', 'Doanh thu trước giảm giá (VND)'],
    ...report.topFoods.map(item => [item.name, item.quantity, item.grossRevenue]),
    [], ['Danh sách đơn hàng đã thanh toán'],
    ['Mã đơn', 'Ngày giờ thanh toán (GMT+7)', 'Bàn', 'Phương thức', 'Số tiền (VND)']
  ]) res.write(csvRow(row));

  // Stream all matching orders without a hidden 200/500 row cap.
  const cursor = Order.aggregate([...paidOrderStages(selection),
    { $sort: { effectivePaidAt: -1 } },
    { $project: { _id: 0, orderCode: 1, effectivePaidAt: 1,
      tableNumber: 1, paymentMethod: 1, totalAmount: 1 } }
  ]).cursor({ batchSize: 200 });
  for await (const order of cursor) {
    const timestamp = new Date(order.effectivePaidAt).toLocaleString('vi-VN', { timeZone: ZONE });
    res.write(csvRow([order.orderCode, timestamp, order.tableNumber || 'Mang về',
      order.paymentMethod, order.totalAmount]));
  }
  res.end();
}
