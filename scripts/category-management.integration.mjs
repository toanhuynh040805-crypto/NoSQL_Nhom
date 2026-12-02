import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = 'http://127.0.0.1:5000';
async function request(path, method, token, body, expected = 200) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(data));
  return data;
}

const authenticate = async email => {
  const response = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: '123456' })
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
};

const admin = await authenticate('admin@quanan.vn');
const staff = await authenticate('staff@quanan.vn');
const categoriesBefore = (await request('/api/categories', 'GET', admin)).categories;
const existingFood = categoriesBefore.find(category => category.slug === 'lau-bo');
const existingDrink = categoriesBefore.find(category => category.slug === 'bia');
assert.ok(existingFood && existingDrink);

const name = 'Danh mục thử ' + randomUUID().slice(0, 9);
const created = await request('/api/admin/categories', 'POST', admin, {
  name, type: 'food', description: 'Danh mục thử nghiệm'
}, 201);
assert.ok(created.category._id);
const id = created.category._id;
const slug = created.category.slug;
await request('/api/admin/categories', 'POST', admin, {
  name: name.toUpperCase(), type: 'food', description: ''
}, 409);
const edited = await request('/api/admin/categories/' + id, 'PUT', admin, {
  name: name + ' mới', type: 'drink', description: 'Mô tả cập nhật'
});
assert.equal(edited.category.name, name + ' mới');
assert.equal(edited.category.type, 'drink');
assert.equal(edited.category.description, 'Mô tả cập nhật');
assert.equal(edited.category.slug, slug);
const after = (await request('/api/categories', 'GET', admin)).categories;
assert.equal(after.find(category => category._id === id)?.type, 'drink');
await request('/api/admin/categories/' + id, 'PUT', admin, { name: existingFood.name }, 409);
await request('/api/admin/categories/' + id, 'PUT', admin, { type: 'snacks' }, 400);
await request('/api/admin/categories/' + existingDrink._id, 'PUT', admin, { type: 'food' }, 409);
await request('/api/admin/categories/' + id, 'PUT', staff, { name: 'Không có quyền' }, 403);
console.log('PASS: create/edit categories, preserve stable slug, refresh cache, guard duplicates and role.');
