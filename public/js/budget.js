import { html, useState, usePlan, useAct, ask, Btn, Icon, Head, Modal, Form, Empty, Sample } from './core.js';
import { inr, fmtDate, today, budgetTotals } from './shared/calc.js';

const CATS = ['Venue', 'Catering', 'Decor', 'Photography', 'Outfits', 'Jewellery', 'Music', 'Invitations', 'Travel and stay', 'Gifts', 'Makeup and mehendi', 'Other'];
export function Budget() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), b = budgetTotals(plan), limit = plan.wedding.total_budget;
  const F = [
    { k: 'title', label: 'Item', required: true, max: 150 }, { k: 'category', label: 'Category', required: true, max: 60, half: true, list: [...new Set([...CATS, ...plan.budget.map((x) => x.category)])] }, { k: 'vendor', label: 'Vendor', max: 150, half: true },
    { k: 'planned', label: 'Planned (₹)', type: 'number', min: 0, step: 'any', half: true }, { k: 'actual', label: 'Actual (₹)', type: 'number', min: 0, step: 'any', half: true }, { k: 'paid', label: 'Paid so far (₹)', type: 'number', min: 0, step: 'any', half: true }, { k: 'due_date', label: 'Payment due', type: 'date', half: true },
    { k: 'from_catering', label: 'Use the live catering total as the actual cost', type: 'check' },
  ];
  const save = async (v) => { if (await act(edit.id ? 'PATCH' : 'POST', '/plan/budget' + (edit.id ? '/' + edit.id : ''), v, 'Saved')) setEdit(null); };
  const del = async (x) => { if (await ask({ title: `Delete ${x.title}?`, text: 'Its planned, actual and paid amounts will be removed.' })) act('DELETE', '/plan/budget/' + x.id, null, 'Deleted'); };
  const due = b.items.filter((i) => i.due > 0).sort((x, y) => (x.due_date || '9').localeCompare(y.due_date || '9'));
  const pay = async (i) => { if (await ask({ title: 'Mark as fully paid?', text: `${i.title}: ${inr(i.due)} will be added to the amount paid.`, yes: 'Mark as paid', kind: 'primary' })) act('PATCH', '/plan/budget/' + i.id, { paid: i.actual }, 'Payment recorded'); };
  const add = html`<${Btn} kind="primary" icon="plus" onClick=${() => setEdit({ planned: 0, actual: 0, paid: 0, from_catering: 0 })}>Add cost<//>`;
  return html`<${Head} title="Budget" text=${limit ? `Total budget ${inr(limit)}` : 'Set your total budget in Settings.'}>${add}<//>
    ${limit > 0 && b.actual > limit && html`<div class="notice warn"><${Icon} n="warn" /><p>Actual costs are ${inr(b.actual - limit)} over your total budget.</p></div>`}
    ${limit > 0 && b.planned > limit && html`<div class="notice warn"><${Icon} n="warn" /><p>Planned costs are ${inr(b.planned - limit)} over your total budget.</p></div>`}
    <div class="tiles"><div class="card tile"><h2>Planned</h2><b>${inr(b.planned)}</b></div><div class="card tile"><h2>Actual</h2><b>${inr(b.actual)}</b></div><div class="card tile"><h2>Paid</h2><b>${inr(b.paid)}</b></div><div class="card tile"><h2>Still to pay</h2><b>${inr(b.due)}</b></div></div>
    ${!b.items.length ? html`<${Empty} title="No costs yet" text="Add what you expect to spend, then fill in the actual cost as you book.">${add}<//>` : html`
    <div class="cols"><section class="card"><h2>Planned and actual by category</h2><${Chart} rows=${b.categories} /></section>
      <section class="card"><h2>Payments due</h2>${due.length ? html`<ul class="list">${due.map((i) => html`<li><span class=${'date' + (i.due_date && i.due_date < today() ? ' late' : '')}>${i.due_date ? fmtDate(i.due_date, { day: 'numeric', month: 'short' }) : 'No date'}</span><span class="grow">${i.title}<br /><strong>${inr(i.due)}</strong>${i.due_date && i.due_date < today() ? ' overdue' : ''}</span><${Btn} onClick=${() => pay(i)}>Mark paid<//></li>`)}</ul>` : html`<p class="muted">Nothing to pay right now.</p>`}</section></div>
    <section class="card"><h2>All costs</h2><div class="scroll"><table class="data"><thead><tr><th>Item</th><th>Category</th><th class="n">Planned</th><th class="n">Actual</th><th class="n">Paid</th><th class="n">To pay</th><th>Due</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${b.items.map((i) => html`<tr key=${i.id}><th scope="row">${i.title} <${Sample} on=${i.sample} />${i.vendor && html`<small>${i.vendor}</small>`}${i.from_catering ? html`<small>Follows the catering total</small>` : ''}</th><td data-l="Category">${i.category}</td><td data-l="Planned" class="n">${inr(i.planned)}</td><td data-l="Actual" class="n">${inr(i.actual)}</td><td data-l="Paid" class="n">${inr(i.paid)}</td><td data-l="To pay" class="n">${inr(i.due)}</td><td data-l="Due">${i.due_date ? fmtDate(i.due_date, { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</td><td><div class="row tight nowrap"><${Btn} kind="ghost" icon="edit" label=${`Edit ${i.title}`} onClick=${() => setEdit(plan.budget.find((x) => x.id === i.id))} /><${Btn} kind="ghost" icon="trash" label=${`Delete ${i.title}`} onClick=${() => del(i)} /></div></td></tr>`)}</tbody></table></div></section>`}
    ${edit && html`<${Modal} title=${edit.id ? 'Edit cost' : 'Add cost'} onClose=${() => setEdit(null)}><${Form} fields=${F} initial=${edit} onSave=${save} onCancel=${() => setEdit(null)} submit="Save cost" /><//>`}`;
}

function Chart({ rows }) {
  const [tip, setTip] = useState(null), max = Math.max(1, ...rows.flatMap((r) => [r.planned, r.actual]));
  const show = (r) => (e) => { const box = e.currentTarget.closest('.chart').getBoundingClientRect(), me = e.currentTarget.getBoundingClientRect(); setTip({ r, y: me.bottom - box.top }); };
  return html`<div class="chart" onPointerLeave=${() => setTip(null)}><div class="legend"><span><i class="planned"></i>Planned</span><span><i class="actual"></i>Actual</span></div>
    ${rows.map((r) => html`<div class="bar-row" key=${r.category} tabindex="0" aria-label=${`${r.category}: planned ${inr(r.planned)}, actual ${inr(r.actual)}`} onPointerEnter=${show(r)} onFocus=${show(r)} onBlur=${() => setTip(null)}><span class="cat">${r.category}</span><div class="bars">${['planned', 'actual'].map((k) => html`<div class="bar"><i class=${k} style=${`width:${(r[k] / max) * 72}%`}></i><span>${inr(r[k])}</span></div>`)}</div></div>`)}
    ${tip && html`<div class="tip" style=${`top:${tip.y}px`} aria-hidden="true"><strong>${tip.r.category}</strong><span>Planned ${inr(tip.r.planned)}</span><span>Actual ${inr(tip.r.actual)}</span><span>${tip.r.actual > tip.r.planned ? `${inr(tip.r.actual - tip.r.planned)} over plan` : `${inr(tip.r.planned - tip.r.actual)} under plan`}</span></div>`}</div>`;
}
