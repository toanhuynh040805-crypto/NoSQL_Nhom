import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Tags, X } from 'lucide-react';
import { api } from '../lib/api.js';

const blankForm = () => ({ mode: 'create', name: '', description: '', type: 'food' });

export default function CategoryManagement({ data, action }) {
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [saving, setSaving] = useState(false);
  const categories = data.categories || [];
  const matches = useMemo(() => categories.filter(category => {
    const term = search.trim().toLocaleLowerCase('vi-VN');
    return (filter === 'all' || category.type === filter) &&
      (!term || [category.name, category.description, category.slug].some(
        value => (value || '').toLocaleLowerCase('vi-VN').includes(term)
      ));
  }), [categories, search, filter]);

  const openEdit = category => setForm({
    mode: 'edit', id: category._id, originalType: category.type,
    name: category.name, description: category.description || '', type: category.type
  });

  const save = async event => {
    event.preventDefault();
    if (!form || saving) return;
    const name = form.name.trim();
    if (name.length < 2) return;
    if (form.mode === 'edit' && form.type !== form.originalType &&
      !window.confirm('Đổi loại danh mục sẽ chuyển các món thuộc danh mục này giữa Bếp và Quầy nước đối với đơn mới. Chỉ tiếp tục nếu bạn đã kiểm tra đúng các món.')) return;
    setSaving(true);
    try {
      const isEdit = form.mode === 'edit';
      const url = isEdit ? '/api/admin/categories/' + form.id : '/api/admin/categories';
      const ok = await action(
        () => api(url, {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify({ name, type: form.type, description: form.description.trim() })
        }),
        isEdit ? 'Đã lưu chỉnh sửa danh mục' : 'Đã tạo danh mục mới'
      );
      if (ok) setForm(null);
    } finally { setSaving(false); }
  };

  return <div className="category-management">
    <p className="directory-description">Quản lý nhóm món, tên hiển thị, mô tả và bộ phận xử lý. Loại <b>Món ăn</b> chuyển tới Bếp; <b>Đồ uống</b> chuyển tới Quầy nước.</p>
    <div className="category-toolbar">
      <label className="directory-search"><Search size={17}/><input type="search"
        placeholder="Tìm tên hoặc mô tả danh mục" value={search}
        onChange={event => setSearch(event.target.value)}/></label>
      <label className="directory-select-label">Loại danh mục<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">Tất cả</option><option value="food">Món ăn</option>
        <option value="drink">Đồ uống</option>
      </select></label>
      <button className="primary-button compact-button" type="button" onClick={() => setForm(blankForm())}><Plus size={16}/> Thêm danh mục</button>
    </div>

    {form && <form className="directory-editor category-editor" onSubmit={save}>
      <div className="directory-editor-head"><h3>{form.mode === 'edit' ? 'Chỉnh sửa danh mục' : 'Tạo danh mục'}</h3>
        <button className="secondary-button" type="button" aria-label="Đóng biểu mẫu"
          onClick={() => setForm(null)}><X size={17}/></button></div>
      <div className="directory-form-grid">
        <label>Tên danh mục<input required minLength={2} maxLength={80}
          value={form.name} placeholder="Ví dụ: Nước giải khát"
          onChange={e => setForm(old => ({ ...old, name: e.target.value }))}/></label>
        <label>Loại / bộ phận xử lý<select value={form.type}
          onChange={e => setForm(old => ({ ...old, type: e.target.value }))}>
          <option value="food">Món ăn — Bếp</option><option value="drink">Đồ uống — Quầy nước</option>
        </select></label>
        <label className="category-description-label">Mô tả<textarea rows={3} maxLength={300}
          placeholder="Mô tả nhóm món..." value={form.description}
          onChange={e => setForm(old => ({ ...old, description: e.target.value }))}/></label>
      </div>
      {form.mode === 'edit' && <p className="directory-hint">Mã danh mục và liên kết với các món đang có được giữ nguyên. Hệ thống không cho chuyển loại danh mục khi vẫn có đơn chưa phục vụ xong thuộc nhóm này.</p>}
      <div className="directory-editor-actions">
        <button className="secondary-button" type="button" onClick={() => setForm(null)}>Hủy</button>
        <button className="primary-button compact-button" type="submit" disabled={saving}>
          {saving ? 'Đang lưu...' : form.mode === 'edit' ? 'Lưu thay đổi' : 'Tạo danh mục'}
        </button>
      </div>
    </form>}

    <div className="category-summary">{matches.length} / {categories.length} danh mục</div>
    <div className="category-grid">
      {matches.map(category => <article className="category-card" key={category._id}>
        <div className="category-icon"><Tags size={19}/></div>
        <div className="category-card-body"><h3>{category.name}</h3>
          <p>{category.description || 'Chưa có mô tả'}</p>
          <span className={'category-type ' + category.type}>{category.type === 'drink' ? 'Đồ uống · Quầy nước' : 'Món ăn · Bếp'}</span>
        </div>
        <button type="button" className="table-action category-edit-button"
          onClick={() => openEdit(category)}><Pencil size={15}/> Sửa</button>
      </article>)}
    </div>
    {matches.length === 0 && <p className="directory-empty">Không tìm thấy danh mục phù hợp.</p>}
  </div>;
}
