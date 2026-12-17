/**
 * DOKUYUCU - Kisisel Butce Modulu
 * Gelir-gider kaydi, kategoriler, aylik butce hedefleri, tasarruf takibi ve finansal ozet
 */

import { db } from '../../core/db.js';
import { escapeHtml, formatCurrency, formatDateTR, todayStr, currentMonthStr } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';
import { renderDonutChart } from '../../ui/charts.js';

const INCOME_CATS = ['Maaş', 'Serbest Çalışma', 'Yatırım', 'Ek Gelir', 'Diğer'];
const EXPENSE_CATS = ['Market', 'Konut / Kira', 'Fatura', 'Ulaşım', 'Sağlık', 'Eğitim', 'Eğlence', 'Giyim', 'Diğer'];

export const budgetModule = {
  id: 'budget',
  title: 'Kişisel Bütçe',
  icon: '💰',
  order: 5,

  state: {
    month: currentMonthStr(),
    tab: 'transactions'
  },

  async mount(container) {
    this.container = container;
    await this.render();
  },

  unmount() {},

  async render() {
    const [transactions, goals, currency] = await Promise.all([
      db.getAll('transactions'),
      db.getAll('budget_goals'),
      db.getSetting('currency', 'TRY')
    ]);

    const monthTx = transactions
      .filter((t) => (t.date || '').startsWith(this.state.month))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = income - expense;
    const savingsRate = income > 0 ? Math.max(0, Math.round(((income - expense) / income) * 100)) : 0;

    this.container.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex items-center gap-2">
          <label class="form-label" style="margin:0;">Dönem:</label>
          <input id="budget-month" type="month" class="input" style="width:auto;" value="${this.state.month}" />
        </div>
        <div class="flex gap-2">
          <button id="add-tx-btn" class="btn btn-primary btn-sm">+ Gelir / Gider Ekle</button>
        </div>
      </div>

      <div class="grid grid-4 mb-4">
        <div class="card stat-card">
          <span class="stat-label">Aylık Gelir</span>
          <span class="stat-value text-success">${formatCurrency(income, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Aylık Gider</span>
          <span class="stat-value text-danger">${formatCurrency(expense, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Net Bakiye</span>
          <span class="stat-value ${balance >= 0 ? 'text-success' : 'text-danger'}">${formatCurrency(balance, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Tasarruf Oranı</span>
          <span class="stat-value">%${savingsRate}</span>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${this.state.tab === 'transactions' ? 'active' : ''}" data-tab="transactions">🧾 İşlemler (${monthTx.length})</button>
        <button class="tab-btn ${this.state.tab === 'limits' ? 'active' : ''}" data-tab="limits">🎯 Aylık Bütçe Hedefleri</button>
        <button class="tab-btn ${this.state.tab === 'savings' ? 'active' : ''}" data-tab="savings">🏦 Tasarruf Kumbarası</button>
      </div>

      <div id="budget-body"></div>
    `;

    this.container.querySelector('#budget-month').addEventListener('change', (e) => {
      this.state.month = e.target.value || currentMonthStr();
      this.render();
    });

    this.container.querySelector('#add-tx-btn').addEventListener('click', () => this.openTxModal());

    this.container.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.tab = b.dataset.tab;
        this.render();
      });
    });

    const body = this.container.querySelector('#budget-body');
    if (this.state.tab === 'transactions') {
      this.renderTransactions(body, monthTx, currency);
    } else if (this.state.tab === 'limits') {
      this.renderLimits(body, monthTx, goals, currency);
    } else {
      this.renderSavings(body, goals, currency);
    }
  },

  renderTransactions(body, monthTx, currency) {
    const expByCat = new Map();
    for (const t of monthTx.filter((x) => x.type === 'expense')) {
      expByCat.set(t.category, (expByCat.get(t.category) || 0) + Number(t.amount || 0));
    }
    const donutItems = Array.from(expByCat.entries()).map(([label, value]) => ({ label, value }));

    body.innerHTML = `
      <div class="grid grid-2 mb-4">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Gider Dağılımı</h3></div>
          ${renderDonutChart({
            items: donutItems,
            emptyText: 'Bu ay gider kaydı yok.',
            valueFormatter: (v) => formatCurrency(v, currency)
          })}
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Son İşlemler</h3></div>
          ${
            monthTx.length === 0
              ? '<div class="empty-state">Bu dönem için henüz gelir veya gider kaydı yok.</div>'
              : `<div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr><th>Tarih</th><th>Kategori</th><th>Açıklama</th><th>Tutar</th><th></th></tr>
                    </thead>
                    <tbody>
                      ${monthTx
                        .map(
                          (t) => `
                        <tr>
                          <td>${formatDateTR(t.date)}</td>
                          <td><span class="badge">${escapeHtml(t.category)}</span></td>
                          <td>${escapeHtml(t.description || '—')}</td>
                          <td class="font-bold ${t.type === 'income' ? 'text-success' : 'text-danger'}">
                            ${t.type === 'income' ? '+' : '-'}${formatCurrency(t.amount, currency)}
                          </td>
                          <td>
                            <button class="btn btn-ghost btn-sm" data-edit-tx="${t.id}">✏️</button>
                            <button class="btn btn-ghost btn-sm" data-del-tx="${t.id}">🗑️</button>
                          </td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>
    `;

    body.querySelectorAll('[data-edit-tx]').forEach((b) => {
      b.addEventListener('click', async () => {
        const tx = await db.get('transactions', b.dataset.editTx);
        if (tx) this.openTxModal(tx);
      });
    });

    body.querySelectorAll('[data-del-tx]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'İşlemi Sil',
          message: 'Bu finansal kayıt silinecek. Devam edilsin mi?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          await db.delete('transactions', b.dataset.delTx);
          showToast('Kayıt silindi.', 'info');
          this.render();
        }
      });
    });
  },

  renderLimits(body, monthTx, goals, currency) {
    const limits = goals.filter((g) => g.kind === 'limit' && g.month === this.state.month);
    const spentByCat = new Map();
    for (const t of monthTx.filter((x) => x.type === 'expense')) {
      spentByCat.set(t.category, (spentByCat.get(t.category) || 0) + Number(t.amount || 0));
    }

    body.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <p class="text-sm text-muted" style="margin:0;">Kategoriler için aylık harcama tavanı belirleyin.</p>
        <button id="add-limit-btn" class="btn btn-primary btn-sm">+ Kategori Limiti Ekle</button>
      </div>
      ${
        limits.length === 0
          ? '<div class="empty-state">Bu ay için tanımlanmış bütçe limiti yok.</div>'
          : `<div class="grid grid-2">
              ${limits
                .map((l) => {
                  const spent = spentByCat.get(l.category) || 0;
                  const target = Math.max(1, Number(l.targetAmount || 1));
                  const pct = Math.min(100, Math.round((spent / target) * 100));
                  const over = spent > target;
                  return `
                  <div class="card">
                    <div class="flex justify-between items-center mb-2">
                      <strong>${escapeHtml(l.category)}</strong>
                      <button class="btn btn-ghost btn-sm" data-del-goal="${l.id}">🗑️</button>
                    </div>
                    <div class="flex justify-between text-sm mb-2">
                      <span>Harcanan: <strong>${formatCurrency(spent, currency)}</strong></span>
                      <span>Limit: <strong>${formatCurrency(target, currency)}</strong></span>
                    </div>
                    <div class="progress mb-2">
                      <div class="progress-bar" style="width:${pct}%;background:${over ? 'var(--danger)' : 'var(--primary)'};"></div>
                    </div>
                    <div class="text-xs ${over ? 'text-danger font-bold' : 'text-muted'}">
                      ${over ? `⚠️ Limit ${formatCurrency(spent - target, currency)} aşıldı!` : `Kalan: ${formatCurrency(target - spent, currency)} (%${pct})`}
                    </div>
                  </div>`;
                })
                .join('')}
            </div>`
      }
    `;

    body.querySelector('#add-limit-btn').addEventListener('click', () => {
      openModal({
        title: 'Aylık Kategori Limiti',
        size: 'sm',
        contentHtml: `
          <form id="limit-form">
            <div class="form-group">
              <label class="form-label">Kategori</label>
              <select class="select" name="category">
                ${EXPENSE_CATS.map((c) => `<option value="${c}">${c}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Aylık Limit Tutarı *</label>
              <input class="input" type="number" step="0.01" min="1" name="targetAmount" required />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Kaydet</button>
            </div>
          </form>
        `,
        onMount: (mBody, close) => {
          mBody.querySelector('[data-close]').addEventListener('click', close);
          mBody.querySelector('#limit-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await db.put('budget_goals', {
              kind: 'limit',
              month: this.state.month,
              category: fd.get('category'),
              targetAmount: Number(fd.get('targetAmount'))
            });
            showToast('Bütçe limiti eklendi.', 'success');
            close();
            this.render();
          });
        }
      });
    });

    body.querySelectorAll('[data-del-goal]').forEach((b) => {
      b.addEventListener('click', async () => {
        await db.delete('budget_goals', b.dataset.delGoal);
        this.render();
      });
    });
  },

  renderSavings(body, goals, currency) {
    const savings = goals.filter((g) => g.kind === 'saving');
    body.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <p class="text-sm text-muted" style="margin:0;">Tasarruf hedeflerinizi ve birikimlerinizi takip edin.</p>
        <button id="add-saving-btn" class="btn btn-primary btn-sm">+ Yeni Tasarruf Hedefi</button>
      </div>
      ${
        savings.length === 0
          ? '<div class="empty-state">Henüz tasarruf hedefi oluşturulmadı.</div>'
          : `<div class="grid grid-2">
              ${savings
                .map((s) => {
                  const target = Math.max(1, Number(s.targetAmount || 1));
                  const current = Number(s.currentAmount || 0);
                  const pct = Math.min(100, Math.round((current / target) * 100));
                  return `
                  <div class="card">
                    <div class="flex justify-between items-center mb-2">
                      <strong>${escapeHtml(s.title)}</strong>
                      <button class="btn btn-ghost btn-sm" data-del-sav="${s.id}">🗑️</button>
                    </div>
                    <div class="flex justify-between text-sm mb-2">
                      <span>Biriken: <strong>${formatCurrency(current, currency)}</strong></span>
                      <span>Hedef: <strong>${formatCurrency(target, currency)}</strong></span>
                    </div>
                    <div class="progress mb-3"><div class="progress-bar" style="width:${pct}%;background:var(--success);"></div></div>
                    <div class="flex justify-between items-center">
                      <span class="text-xs text-muted">Tamamlanan: %${pct}</span>
                      <button class="btn btn-secondary btn-sm" data-add-sav-amt="${s.id}">+ Birikim Ekle</button>
                    </div>
                  </div>`;
                })
                .join('')}
            </div>`
      }
    `;

    body.querySelector('#add-saving-btn').addEventListener('click', () => {
      openModal({
        title: 'Yeni Tasarruf Hedefi',
        size: 'sm',
        contentHtml: `
          <form id="sav-form">
            <div class="form-group">
              <label class="form-label">Hedef Adı *</label>
              <input class="input" name="title" required placeholder="Örn: Acil Durum Fonu, Tatil" />
            </div>
            <div class="form-group">
              <label class="form-label">Hedef Tutar *</label>
              <input class="input" type="number" step="0.01" min="1" name="targetAmount" required />
            </div>
            <div class="form-group">
              <label class="form-label">Başlangıç Birikimi</label>
              <input class="input" type="number" step="0.01" min="0" name="currentAmount" value="0" />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Oluştur</button>
            </div>
          </form>
        `,
        onMount: (mBody, close) => {
          mBody.querySelector('[data-close]').addEventListener('click', close);
          mBody.querySelector('#sav-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await db.put('budget_goals', {
              kind: 'saving',
              title: String(fd.get('title')).trim(),
              targetAmount: Number(fd.get('targetAmount')),
              currentAmount: Number(fd.get('currentAmount') || 0)
            });
            showToast('Tasarruf hedefi oluşturuldu.', 'success');
            close();
            this.render();
          });
        }
      });
    });

    body.querySelectorAll('[data-add-sav-amt]').forEach((b) => {
      b.addEventListener('click', async () => {
        const goal = await db.get('budget_goals', b.dataset.addSavAmt);
        if (!goal) return;
        openModal({
          title: `${escapeHtml(goal.title)} — Birikim Ekle`,
          size: 'sm',
          contentHtml: `
            <form id="add-amt-form">
              <div class="form-group">
                <label class="form-label">Eklenecek Tutar *</label>
                <input class="input" type="number" step="0.01" min="0.01" name="amt" required />
              </div>
              <div class="flex justify-end gap-2">
                <button type="button" class="btn btn-secondary" data-close>İptal</button>
                <button type="submit" class="btn btn-primary">Ekle</button>
              </div>
            </form>
          `,
          onMount: (mBody, close) => {
            mBody.querySelector('[data-close]').addEventListener('click', close);
            mBody.querySelector('#add-amt-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              const amt = Number(new FormData(e.target).get('amt'));
              goal.currentAmount = Number(goal.currentAmount || 0) + amt;
              await db.put('budget_goals', goal);
              showToast('Birikim güncellendi!', 'success');
              close();
              this.render();
            });
          }
        });
      });
    });

    body.querySelectorAll('[data-del-sav]').forEach((b) => {
      b.addEventListener('click', async () => {
        await db.delete('budget_goals', b.dataset.delSav);
        this.render();
      });
    });
  },

  openTxModal(tx = null) {
    const initialType = tx?.type || 'expense';
    openModal({
      title: tx ? 'İşlemi Düzenle' : 'Yeni Gelir / Gider',
      size: 'sm',
      contentHtml: `
        <form id="tx-form">
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Tür</label>
              <select class="select" name="type" id="tx-type">
                <option value="expense" ${initialType === 'expense' ? 'selected' : ''}>Gider</option>
                <option value="income" ${initialType === 'income' ? 'selected' : ''}>Gelir</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Tarih</label>
              <input class="input" type="date" name="date" required value="${escapeHtml(tx?.date || todayStr())}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Kategori</label>
            <select class="select" name="category" id="tx-cat"></select>
          </div>
          <div class="form-group">
            <label class="form-label">Tutar *</label>
            <input class="input" type="number" step="0.01" min="0.01" name="amount" required value="${tx?.amount || ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Açıklama</label>
            <input class="input" name="description" value="${escapeHtml(tx?.description || '')}" placeholder="İsteğe bağlı not" />
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" data-close>İptal</button>
            <button type="submit" class="btn btn-primary">${tx ? 'Güncelle' : 'Kaydet'}</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        const typeEl = body.querySelector('#tx-type');
        const catEl = body.querySelector('#tx-cat');
        const fillCats = () => {
          const list = typeEl.value === 'income' ? INCOME_CATS : EXPENSE_CATS;
          catEl.innerHTML = list
            .map((c) => `<option value="${c}" ${tx?.category === c ? 'selected' : ''}>${c}</option>`)
            .join('');
        };
        fillCats();
        typeEl.addEventListener('change', fillCats);

        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('#tx-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          await db.put('transactions', {
            ...(tx || {}),
            type: fd.get('type'),
            date: fd.get('date'),
            category: fd.get('category'),
            amount: Number(fd.get('amount')),
            description: String(fd.get('description') || '').trim()
          });
          showToast(tx ? 'İşlem güncellendi.' : 'İşlem kaydedildi.', 'success');
          close();
          this.render();
        });
      }
    });
  }
};
