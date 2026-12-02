import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const root = 'http://127.0.0.1:5000';
async function request(method, path, token, body, expected = 200) {
  const response = await fetch(root + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  assert.equal(
    response.status, expected,
    method + ' ' + path + ': expected HTTP ' + expected + ', got ' + response.status + ': ' + JSON.stringify(data)
  );
  return data;
}
const login = async email => request('POST', '/api/auth/login', null, { email, password: '123456' });

const staff = await login('staff@quanan.vn');
const cashier = await login('thungan@quanan.vn');
const kitchen = await login('bep@quanan.vn');
const admin = await login('admin@quanan.vn');
const customer = await login('khach@quanan.vn');
const st = staff.token, ct = cashier.token, kt = kitchen.token, at = admin.token, ut = customer.token;
const overview = await request('GET', '/api/nosql/overview', at);
assert.equal(overview.mongodb.database, 'restaurant_nosql');
assert.ok(overview.mongodb.collections.some(item => item.name === 'foods' && item.count >= 37));
for (const node of ['Customer', 'Food', 'Category']) {
  assert.ok(overview.neo4j.nodes.some(item => item.name === node && item.count > 0),
    'MongoDB seed must sync Neo4j ' + node + ' nodes');
}
for (const edge of ['ORDERED', 'REVIEWED', 'BELONGS_TO']) {
  assert.ok(overview.neo4j.relationships.some(item => item.name === edge && item.count > 0),
    'Seed should include Neo4j relationship: ' + edge);
}
await request('GET', '/api/nosql/overview', st, undefined, 403);
await request('GET', '/api/nosql/overview', ut, undefined, 403);

await request('GET', '/api/staff/tables', ut, undefined, 403);
await request('GET', '/api/staff/tables', kt, undefined, 403);

const directoryCustomers = await request('GET', '/api/admin/customers', at);
assert.ok(directoryCustomers.customers.some(item => item._id === customer.user.id));
assert.ok(directoryCustomers.customers.every(item => item.role === 'customer'));
assert.ok(directoryCustomers.customers.every(item => !('passwordHash' in item)));
const directoryEmployees = await request('GET', '/api/admin/employees', at);
assert.ok(directoryEmployees.employees.some(item => item._id === admin.user.id));
assert.ok(directoryEmployees.employees.every(item => item.role !== 'customer'));
await request('GET', '/api/admin/customers', st, undefined, 403);
await request('GET', '/api/admin/employees', ut, undefined, 403);
await request('PATCH', '/api/admin/customers/' + customer.user.id, at, { role: 'admin' }, 400);
await request('PATCH', '/api/admin/users/' + customer.user.id, at, { role: 'staff' }, 409);
await request('PATCH', '/api/admin/employees/' + admin.user.id, at, { isActive: false }, 409);

const testStaffEmail = 'new-staff-' + randomUUID().slice(0, 12) + '@example.test';
const testStaff = await request('POST', '/api/admin/employees', at, {
  fullName: 'Nhân viên thử nghiệm', email: testStaffEmail, role: 'staff',
  password: 'pass-test-2026'
}, 201);
assert.equal(testStaff.employee.role, 'staff');
assert.ok(!('passwordHash' in testStaff.employee));
const staffId = testStaff.employee._id;
const updatedStaff = await request('PATCH', '/api/admin/employees/' + staffId, at, {
  role: 'cashier', fullName: 'Nhân viên mới'
});
assert.equal(updatedStaff.employee.role, 'cashier');
await request('PATCH', '/api/admin/employees/' + staffId, at, { isActive: false });
const newAccount = await request('GET', '/api/admin/employees', at);
assert.equal(newAccount.employees.find(item => item._id === staffId)?.isActive, false);



const floors = await request('GET', '/api/staff/tables', st);
const candidates = floors.tables.filter(t => t.status === 'available' && t.capacity >= 2);
assert.ok(candidates.length >= 4, 'need available sample tables');
const [table, dest, other, booked] = candidates;
const menu = await request('GET', '/api/foods?limit=50', st);
assert.ok(menu.foods.length > 0, 'menu should be seeded');

const opened = await request('POST', '/api/staff/tables/' + table._id + '/open', st, {
  guestCount: 2, customerName: 'Khách thử nghiệm CI'
}, 201);
const sessionId = opened.session._id;
const details = await request('GET', '/api/staff/sessions/' + sessionId, st);
assert.equal(details.lock.ownerId, staff.user.id, 'lock owner is publicUser.id');
await request('POST', '/api/staff/tables/' + table._id + '/open', st, { guestCount: 2 }, 409);
await request('PUT', '/api/tables/' + table._id, at, { status: 'available' }, 409);

const requestId = randomUUID();
const item = { foodId: menu.foods[0]._id, quantity: 2, note: 'Không cay' };
const first = await request('POST', '/api/staff/sessions/' + sessionId + '/orders', st, {
  items: [item], priority: 'urgent', clientRequestId: requestId
}, 201);
assert.equal(first.order.source, 'staff');
assert.equal(first.order.priority, 'urgent');
const again = await request('POST', '/api/staff/sessions/' + sessionId + '/orders', st, {
  items: [item], priority: 'urgent', clientRequestId: requestId
});
assert.equal(again.duplicate, true, 'replayed order request must be idempotent');
const orderId = first.order._id;
const adjusted = await request('PATCH', '/api/staff/orders/' + orderId + '/items/0', st, {
  quantity: 3
});
assert.equal(adjusted.order.items[0].quantity, 3);

await request('PATCH', '/api/orders/' + orderId + '/status', kt, { status: 'preparing' });
await request('PATCH', '/api/staff/orders/' + orderId + '/items/0', st, { quantity: 4 }, 409);
await request('PATCH', '/api/orders/' + orderId + '/status', kt, { status: 'ready' });
await request('PATCH', '/api/orders/' + orderId + '/status', st, { status: 'completed' });
const billQuote = (await request('GET', '/api/payments/session/' + sessionId + '/quote', ct)).quote;
assert.equal(billQuote.amount, menu.foods[0].price * 3, 'table bill must reflect updated quantity');
assert.equal(billQuote.transfer.bankName, 'BIDV');
assert.equal(billQuote.transfer.bankBin, '970418');
assert.equal(billQuote.transfer.bankAccountNo, '5811704638');
assert.match(billQuote.transfer.qrUrl, /img\.vietqr\.io/);
await request('PATCH', '/api/orders/' + orderId + '/payment', ct, { paymentStatus: 'paid' }, 410);
// Cashier may settle a fully served table even while the waiter lock exists.
// Payment confirmation now automatically closes the session and returns the table.
const cashPaymentRequest = {
  method: 'cash', expectedAmount: billQuote.amount,
  cashReceived: billQuote.amount + 50000, requestId: randomUUID()
};
const cashPaid = await request('POST', '/api/payments/session/' + sessionId + '/confirm', ct, cashPaymentRequest, 201);
assert.equal(cashPaid.receipt.changeAmount, 50000);
assert.equal(cashPaid.receipt.method, 'cash');
assert.equal(cashPaid.autoClosed, true, 'confirm payment must automatically close the table');
assert.equal(cashPaid.tableStatus, 'available');
await request('GET', '/api/staff/sessions/' + sessionId, ct, undefined, 404);
await request('POST', '/api/staff/sessions/' + sessionId + '/orders', st, {
  items: [item], clientRequestId: randomUUID()
}, 404);
const replay = await request('POST', '/api/payments/session/' + sessionId + '/confirm', ct, cashPaymentRequest);
assert.equal(replay.duplicate, true, 'double submit must not produce another receipt');
assert.equal(replay.autoClosed, true, 'replay should preserve automatic table settlement');
const after = await request('GET', '/api/staff/tables', st);
assert.equal(after.tables.find(t => t._id === table._id)?.status, 'available');
assert.equal(after.tables.find(t => t._id === table._id)?.activeSession, null);

const second = await request('POST', '/api/staff/tables/' + other._id + '/open', st, {
  guestCount: 2
}, 201);
await request('PATCH', '/api/staff/sessions/' + second.session._id + '/transfer', st, {
  destinationTableId: dest._id
});
const transferred = await request('GET', '/api/staff/sessions/' + second.session._id, st);
assert.equal(transferred.session.tableNumber, dest.name);
// Transfer payments accept a verified bank receipt without an optional transaction
// reference, then automatically release the destination table.
const wireTicket = await request('POST', '/api/staff/sessions/' + second.session._id + '/orders', st, {
  items: [{ foodId: menu.foods[0]._id, quantity: 1 }],
  priority: 'normal', clientRequestId: randomUUID()
}, 201);
await request('PATCH', '/api/orders/' + wireTicket.order._id + '/status', kt, { status: 'preparing' });
await request('PATCH', '/api/orders/' + wireTicket.order._id + '/status', kt, { status: 'ready' });
await request('PATCH', '/api/orders/' + wireTicket.order._id + '/status', st, { status: 'completed' });
const wireTableQuote = (await request('GET', '/api/payments/session/' + second.session._id + '/quote', ct)).quote;
const wireTablePayment = await request('POST', '/api/payments/session/' + second.session._id + '/confirm', ct, {
  method: 'bank-transfer', expectedAmount: wireTableQuote.amount,
  bankVerifiedManually: true, bankTransactionRef: '',
  requestId: randomUUID()
}, 201);
assert.equal(wireTablePayment.receipt.method, 'bank-transfer');
assert.equal(wireTablePayment.autoClosed, true);
await request('GET', '/api/staff/sessions/' + second.session._id, ct, undefined, 404);
const afterWireTable = await request('GET', '/api/staff/tables', ct);
assert.equal(afterWireTable.tables.find(t => t._id === dest._id)?.status, 'available');

const date = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
const reserve = await request('POST', '/api/reservations', ut, {
  reservedAt: date, guestCount: 2, phone: '0988123456'
}, 201);
await request('PATCH', '/api/reservations/' + reserve.reservation._id + '/status', at, {
  status: 'confirmed', tableId: booked._id
});
const fromFuture = await request('GET', '/api/staff/tables', st);
assert.equal(fromFuture.tables.find(t => t._id === booked._id)?.status, 'available', 'future bookings must not block table now');

const duplicateBooking = await request('POST', '/api/reservations', ut, {
  reservedAt: date, guestCount: 2, phone: '0988123456'
}, 201);
await request('PATCH', '/api/reservations/' + duplicateBooking.reservation._id + '/status', at, {
  status: 'confirmed', tableId: booked._id
}, 409);
await request('PATCH', '/api/reservations/' + reserve.reservation._id + '/cancel', ut);

// Customer takes away food and views a personal bank-transfer quote.
// The QR does NOT mark the bill paid until the cashier verifies the received funds.
await request('PUT', '/api/cart/items/' + menu.foods[0]._id, ut, { quantity: 1 });
const takeaway = await request('POST', '/api/orders', ut, {
  orderType: 'takeaway', paymentMethod: 'bank-transfer'
}, 201);
const customerQuote = (await request('GET', '/api/payments/order/' + takeaway.order._id + '/quote', ut)).quote;
assert.equal(customerQuote.transfer.bankAccountName, 'HUYNH DUC TOAN');
assert.equal(customerQuote.amount, takeaway.order.totalAmount);
await request('POST', '/api/payments/order/' + takeaway.order._id + '/confirm', ut, {
  method: 'bank-transfer', expectedAmount: customerQuote.amount,
  bankVerifiedManually: true, bankTransactionRef: 'TEST-REF-CUSTOMER-1001', requestId: randomUUID()
}, 403);
await request('POST', '/api/payments/order/' + takeaway.order._id + '/confirm', ct, {
  method: 'bank-transfer', expectedAmount: customerQuote.amount,
  bankVerifiedManually: false, bankTransactionRef: 'TEST-REF-CUSTOMER-1001', requestId: randomUUID()
}, 400);
const wire = await request('POST', '/api/payments/order/' + takeaway.order._id + '/confirm', ct, {
  method: 'bank-transfer', expectedAmount: customerQuote.amount,
  bankVerifiedManually: true, bankTransactionRef: 'TEST-REF-CUSTOMER-1001', requestId: randomUUID()
}, 201);
assert.equal(wire.receipt.method, 'bank-transfer');
assert.equal(wire.receipt.bankVerifiedManually, true);
const afterWire = (await request('GET', '/api/orders/mine', ut)).orders
  .find(order => order._id === takeaway.order._id);
assert.equal(afterWire.paymentStatus, 'paid');
assert.equal(afterWire.paymentMethod, 'bank-transfer');

const bar = await login('quaynuoc@quanan.vn');
assert.equal(bar.user.role, 'bar');
await request('GET', '/api/orders/queue?station=kitchen', bar.token, undefined, 403);
const drink = menu.foods.find(food => food.category?.type === 'drink');
const food = menu.foods.find(food => food.category?.type === 'food');
assert.ok(drink && food, 'need food and drink categories');

const mixOpen = await request('POST', '/api/staff/tables/' + table._id + '/open', st, {
  guestCount: 2
}, 201);
const mixSession = mixOpen.session._id;
const mixOrder = await request('POST', '/api/staff/sessions/' + mixSession + '/orders', st, {
  items: [{ foodId: food._id, quantity: 1 }, { foodId: drink._id, quantity: 1 }],
  clientRequestId: randomUUID(), priority: 'normal'
}, 201);
const mixId = mixOrder.order._id;
const kitchenLine = mixOrder.order.items.findIndex(item => item.station === 'kitchen');
const barLine = mixOrder.order.items.findIndex(item => item.station === 'bar');
assert.equal(kitchenLine, 0);
assert.equal(barLine, 1);
const kitchenQueue = await request('GET', '/api/orders/queue?station=kitchen', kt);
const drinkQueue = await request('GET', '/api/orders/queue?station=bar', bar.token);
const kitchenTicket = kitchenQueue.orders.find(order => order._id === mixId);
const barTicket = drinkQueue.orders.find(order => order._id === mixId);
assert.equal(kitchenTicket.items.length, 1);
assert.equal(kitchenTicket.items[0].station, 'kitchen');
assert.equal(barTicket.items.length, 1);
assert.equal(barTicket.items[0].station, 'bar');
await request('PATCH', '/api/orders/' + mixId + '/status', kt, { status: 'preparing' }, 409);
await request('PATCH', '/api/orders/' + mixId + '/items/' + barLine + '/status', kt, { status: 'preparing' }, 403);
await request('PATCH', '/api/orders/' + mixId + '/items/' + kitchenLine + '/status', bar.token, { status: 'preparing' }, 403);
await request('PATCH', '/api/orders/' + mixId + '/status', st, { status: 'completed' }, 409);
await request('PATCH', '/api/orders/' + mixId + '/items/' + barLine + '/status', bar.token, { status: 'preparing' });
const editFoodBeforeKitchen = await request('PATCH', '/api/staff/orders/' + mixId + '/items/' + kitchenLine, st, {
  quantity: 2
});
assert.equal(editFoodBeforeKitchen.order.items[kitchenLine].quantity, 2);
await request('PATCH', '/api/orders/' + mixId + '/items/' + kitchenLine + '/status', kt, { status: 'preparing' });
await request('PATCH', '/api/staff/orders/' + mixId + '/items/' + kitchenLine, st, { quantity: 3 }, 409);
await request('PATCH', '/api/orders/' + mixId + '/items/' + kitchenLine + '/status', kt, { status: 'ready' });
await request('PATCH', '/api/orders/' + mixId + '/status', st, { status: 'completed' }, 409);
await request('PATCH', '/api/orders/' + mixId + '/items/' + barLine + '/status', bar.token, { status: 'ready' });
const allReady = await request('GET', '/api/staff/sessions/' + mixSession, st);
assert.equal(allReady.orders.find(order => order._id === mixId).status, 'ready');
await request('PATCH', '/api/orders/' + mixId + '/status', st, { status: 'completed' });
const mixQuote = (await request('GET', '/api/payments/session/' + mixSession + '/quote', ct)).quote;
const mixPaid = await request('POST', '/api/payments/session/' + mixSession + '/confirm', ct, {
  method: 'cash', expectedAmount: mixQuote.amount,
  cashReceived: mixQuote.amount, requestId: randomUUID()
}, 201);
assert.equal(mixPaid.autoClosed, true);

const hcmDay = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const monthly = hcmDay.slice(0, 7);
const currentQuarter = Math.floor((Number(hcmDay.slice(5, 7)) - 1) / 3) + 1;
const salesDay = await request('GET', '/api/admin/reports?period=day&date=' + hcmDay, at);
const salesMonth = await request('GET', '/api/admin/reports?period=month&month=' + monthly, at);
const salesQuarter = await request('GET', '/api/admin/reports?period=quarter&year=' + hcmDay.slice(0, 4) + '&quarter=' + currentQuarter, at);
assert.ok(salesDay.summary.revenue >= mixQuote.amount);
assert.ok(salesMonth.summary.revenue >= salesDay.summary.revenue);
assert.ok(salesQuarter.summary.revenue >= salesMonth.summary.revenue);
assert.equal(salesDay.period.timezone, 'Asia/Ho_Chi_Minh');
await request('GET', '/api/admin/reports?period=day&date=2026-02-31', at, undefined, 400);
await request('GET', '/api/admin/reports?period=month&month=2026-13', at, undefined, 400);
await request('GET', '/api/admin/reports/export?period=day&date=' + hcmDay, st, undefined, 403);
const exported = await fetch(root + '/api/admin/reports/export?period=day&date=' + hcmDay, {
  headers: { Authorization: 'Bearer ' + at }
});
assert.equal(exported.status, 200);
assert.match(exported.headers.get('content-type'), /text\/csv/);
const csv = await exported.text();
assert.ok(csv.includes('BÁO CÁO DOANH THU QUÁN ĂN'));
assert.ok(csv.includes(mixOrder.order.orderCode));
console.log('PASS: mixed kitchen/bar tickets stay separated; reports day/month/quarter and CSV export.');

console.log('PASS: payment auto-returns tables, bank transfer with optional reference, receipt idempotency, waiter/kitchen/cashier, reservations.');
