/**
 * Achievement gallery with card waterfall + list view.
 * The gallery is designed to operate on plain data objects and can be
 * embedded inside Vue, React or vanilla apps.
 */

const TEMPLATE = `
  <div class="okc-gallery">
    <div class="okc-tabbar" role="tablist">
      <button type="button" class="is-active" data-view="card">卡片瀑布流</button>
      <button type="button" data-view="list">列表视图</button>
    </div>
    <div class="okc-gallery-body">
      <div class="okc-gallery-card-view"></div>
      <table class="okc-table okc-gallery-list-view" style="display:none;">
        <thead>
          <tr>
            <th scope="col"><input type="checkbox" data-select-all /></th>
            <th scope="col">名称</th>
            <th scope="col">类别</th>
            <th scope="col">时间</th>
            <th scope="col">附加信息</th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
    </div>
  </div>
`;

const ICONS = {
  award: '🏆',
  ip: '📜',
  project: '💼'
};

function createNode(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

function formatDateRange(item) {
  if (item.start && item.end) {
    return `${item.start} - ${item.end}`;
  }
  return item.year || item.start || '';
}

function renderCard(item) {
  const icon = ICONS[item.kind] || '📌';
  const badgeLabel =
    item.kind === 'award'
      ? item.level || '荣誉'
      : item.kind === 'ip'
        ? item.rank || '知识产权'
        : item.funding || '课题';

  const meta =
    item.kind === 'award'
      ? `${item.issuer || '授予单位'} · ${item.year || ''}`
      : item.kind === 'ip'
        ? `${item.code || ''} · 第${item.rank || '1'}完成人`
        : `${item.source || ''} · ${formatDateRange(item)}`;

  const media =
    item.kind === 'ip' && item.thumbnail
      ? `<figure class="okc-card-media"><img src="${item.thumbnail}" alt="${item.title} 缩略图" /></figure>`
      : '';

  return createNode(`
    <article class="okc-card okc-gallery-card" data-id="${item.id}">
      <header class="okc-card-header">
        <span class="okc-badge">${icon} ${badgeLabel}</span>
        <h3>${item.title}</h3>
      </header>
      ${media}
      <p class="okc-card-meta">${meta}</p>
    </article>
  `);
}

function renderListRow(item) {
  const row = createNode(`
    <tr data-id="${item.id}">
      <td><input type="checkbox" data-row-check /></td>
      <td>${item.title}</td>
      <td>${item.kind}</td>
      <td>${formatDateRange(item)}</td>
      <td>${item.issuer || item.code || item.source || ''}</td>
    </tr>
  `);
  return row;
}

export class AchievementGallery {
  constructor(root, options = {}) {
    if (!root) {
      throw new Error('AchievementGallery requires a root element');
    }

    this.root = root;
    this.items = Array.isArray(options.items) ? options.items : [];
    this.onSelect = options.onSelect || (() => {});
    this.nodes = {};

    this.#mount();
    this.render();
  }

  #mount() {
    this.root.classList.add('okc-gallery-host');
    this.root.innerHTML = TEMPLATE;

    this.nodes.tabs = Array.from(this.root.querySelectorAll('[data-view]'));
    this.nodes.cardView = this.root.querySelector('.okc-gallery-card-view');
    this.nodes.listView = this.root.querySelector('.okc-gallery-list-view');
    this.nodes.listBody = this.root.querySelector('.okc-gallery-list-view tbody');
    this.nodes.selectAll = this.root.querySelector('[data-select-all]');

    this.nodes.tabs.forEach((tab) => {
      tab.addEventListener('click', () => this.switchView(tab.dataset.view));
    });

    this.nodes.selectAll.addEventListener('change', (event) => {
      const checked = event.target.checked;
      this.nodes.listBody.querySelectorAll('[data-row-check]').forEach((input) => {
        input.checked = checked;
      });
      this.emitSelection();
    });
  }

  switchView(view) {
    this.nodes.tabs.forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.view === view);
    });

    const isCard = view === 'card';
    this.nodes.cardView.style.display = isCard ? 'grid' : 'none';
    this.nodes.listView.style.display = isCard ? 'none' : 'table';
  }

  setItems(items) {
    this.items = Array.isArray(items) ? items : [];
    this.render();
  }

  render() {
    this.renderCards();
    this.renderList();
  }

  renderCards() {
    const fragment = document.createDocumentFragment();
    this.items.forEach((item) => {
      fragment.appendChild(renderCard(item));
    });

    this.nodes.cardView.innerHTML = '';
    this.nodes.cardView.style.gridTemplateColumns = 'repeat(auto-fill, minmax(240px, 1fr))';
    this.nodes.cardView.style.gap = '20px';
    this.nodes.cardView.appendChild(fragment);
  }

  renderList() {
    const fragment = document.createDocumentFragment();
    this.items.forEach((item) => {
      const row = renderListRow(item);
      row.querySelector('[data-row-check]').addEventListener('change', () => this.emitSelection());
      fragment.appendChild(row);
    });

    this.nodes.listBody.innerHTML = '';
    this.nodes.listBody.appendChild(fragment);
    this.nodes.selectAll.checked = false;
  }

  emitSelection() {
    const selected = Array.from(
      this.nodes.listBody.querySelectorAll('[data-row-check]:checked')
    ).map((input) => input.closest('tr').dataset.id);

    this.onSelect(selected);
  }
}

export default AchievementGallery;
