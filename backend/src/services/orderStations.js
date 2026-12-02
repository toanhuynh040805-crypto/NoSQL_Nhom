import { Food } from '../models/Food.js';

// Routing snapshot is stored on the order item. Older orders are classified
// from the current catalog once; no destructive database migration required.
// Canonical drink catalog slugs are protected even when older imported
// categories were mistakenly stored with type=food.
export const stationFromCategory = (type, slug = '') =>
  type === 'drink' || ['nuoc-giai-khat', 'bia'].includes(slug) ? 'bar' : 'kitchen';

export async function initializeItemStations(order) {
  const missing = order.items.filter(item => !item.station);
  if (missing.length) {
    const foods = await Food.find({ _id: { $in: missing.map(item => item.food) } })
      .populate('category', 'type slug').lean();
    const stationByFood = new Map(foods.map(food => [
      String(food._id), stationFromCategory(food.category?.type, food.category?.slug)
    ]));
    for (const item of order.items) {
      if (!item.station) item.station = stationByFood.get(String(item.food)) || 'kitchen';
    }
  }
  // Existing order tickets did not store line-level preparation status.
  const legacyStatus = ['preparing', 'ready', 'completed'].includes(order.status)
    ? (order.status === 'preparing' ? 'preparing' : 'ready') : 'confirmed';
  for (const item of order.items) {
    if (!item.prepStatus) item.prepStatus = legacyStatus;
  }
  return order;
}

export function progressFromItems(items) {
  if (items.every(item => item.prepStatus === 'ready')) return 'ready';
  if (items.some(item => item.prepStatus === 'preparing' || item.prepStatus === 'ready')) return 'preparing';
  return 'confirmed';
}

export function stationAuthorized(role, station) {
  return role === 'admin' || (role === 'kitchen' && station === 'kitchen') ||
    (role === 'bar' && station === 'bar');
}
