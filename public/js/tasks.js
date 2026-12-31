import { html, useState, useRef, usePlan, useAct, ask, confetti, Btn, Icon, Head, Modal, Form, Sample } from './core.js';
import { fmtDate, today } from './shared/calc.js';

const COLS = [['todo', 'To Do'], ['doing', 'In Progress'], ['done', 'Done']];
const FIELDS = [
  { k: 'title', label: 'Task', required: true, max: 200 }, { k: 'due_date', label: 'Due date', type: 'date', half: true },
  { k: 'priority', label: 'Priority', type: 'select', options: [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], half: true },
  { k: 'assignee', label: 'Who', type: 'select', options: [['both', 'Both'], ['bride', 'Bride'], ['groom', 'Groom']], half: true },
  { k: 'status', label: 'Status', type: 'select', options: COLS, half: true }, { k: 'notes', label: 'Notes', type: 'area', max: 2000 },
];

export function Tasks() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), [who, setWho] = useState(''), [drop, setDrop] = useState(null), [local, setLocal] = useState(null);
  const drag = useRef(null);
  const tasks = local || plan.tasks;
  const shown = tasks.filter((t) => !who || t.assignee === who || t.assignee === 'both');
  const main = plan.events.find((e) => e.is_main);
  const canSuggest = main?.date && plan.tasks.some((t) => t.lead_days && !t.due_date && t.status !== 'done');

  const move = async (task, status, before) => {
    if (before === task.id) return;
    // Show the move straight away, then save it.
    const rest = plan.tasks.filter((t) => t.id !== task.id), at = before ? rest.findIndex((t) => t.id === before) : -1;
    rest.splice(at < 0 ? rest.length : at, 0, { ...task, status });
    setLocal(rest);
    const ok = await act('POST', '/plan/tasks/move', { id: task.id, status, before });
    setLocal(null);
    if (ok && status === 'done' && task.status !== 'done') confetti();
  };
  const save = async (v) => {
    const r = await act(edit.id ? 'PATCH' : 'POST', '/plan/tasks' + (edit.id ? '/' + edit.id : ''), v, 'Task saved');
    if (!r) return;
    if (v.status === 'done' && edit.status !== 'done') confetti();
    setEdit(null);
  };
  const del = async (t) => { if (await ask({ title: 'Delete this task?', text: `“${t.title}” will be removed for both of you.` })) act('DELETE', '/plan/tasks/' + t.id, null, 'Task deleted'); };

  // Pointer events, so dragging works with a mouse, a pen or a finger.
  const start = (e, task) => {
    if (e.button || (e.pointerType === 'mouse' ? e.target.closest('button,select,a') && !e.target.closest('.grip') : !e.target.closest('.grip'))) return;
    const card = e.currentTarget, box = card.getBoundingClientRect(), from = [e.clientX, e.clientY];
    let ghost = null, target = null, y = e.clientY, raf;
    const scroll = () => { if (ghost) { const d = y < 90 ? -9 : y > innerHeight - 110 ? 9 : 0; if (d) scrollBy(0, d); } raf = requestAnimationFrame(scroll); };
    const onMove = (m) => {
      if (m.pointerId !== e.pointerId) return;
      if (!ghost) {
        if (Math.hypot(m.clientX - from[0], m.clientY - from[1]) < 6) return;
        ghost = card.cloneNode(true); ghost.className = 'task drag-copy'; ghost.style.width = box.width + 'px'; document.body.append(ghost);
        drag.current = task.id; document.body.classList.add('dragging'); raf = requestAnimationFrame(scroll);
      }
      m.preventDefault(); y = m.clientY;
      ghost.style.transform = `translate(${box.left + m.clientX - from[0]}px,${box.top + m.clientY - from[1]}px) rotate(2deg)`;
      const under = document.elementFromPoint(m.clientX, m.clientY), col = under?.closest('[data-col]');
      if (!col) { target = null; return setDrop(null); }
      const next = [...col.querySelectorAll('.task')].find((c) => +c.dataset.id !== task.id && m.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
      target = { status: col.dataset.col, before: next ? +next.dataset.id : null }; setDrop(target);
    };
    const end = (u) => {
      if (u.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      cancelAnimationFrame(raf); ghost?.remove(); document.body.classList.remove('dragging'); drag.current = null; setDrop(null);
      if (ghost && target && u.type === 'pointerup') move(task, target.status, target.before);
    };
    addEventListener('pointermove', onMove, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };

  return html`<${Head} title="Tasks" text="Drag cards between columns, or use the menu on each card."><select aria-label="Show tasks for" value=${who} onChange=${(e) => setWho(e.currentTarget.value)}><option value="">Everyone’s tasks</option><option value="bride">Bride’s tasks</option><option value="groom">Groom’s tasks</option></select>
      ${canSuggest && html`<${Btn} icon="cal" onClick=${() => act('POST', '/plan/tasks/suggest-dates', {}, 'Due dates added')}>Suggest due dates<//>`}<${Btn} kind="primary" icon="plus" onClick=${() => setEdit({ status: 'todo', priority: 'medium', assignee: 'both' })}>Add task<//><//>
    <div class="board">${COLS.map(([k, label]) => { const list = shown.filter((t) => t.status === k); return html`<section key=${k} class=${'col' + (drop?.status === k ? ' over' : '')} data-col=${k}><h2>${label} <small>${list.length}</small></h2>
      ${list.map((t) => html`<article key=${t.id} data-id=${t.id} class=${`task p-${t.priority}${drag.current === t.id ? ' lifted' : ''}${drop?.before === t.id && drop.status === k ? ' before' : ''}`} onPointerDown=${(e) => start(e, t)}>
        <button class="grip" aria-label=${`Drag ${t.title}`} title="Drag to move"><${Icon} n="grip" /></button>
        <div class="grow"><h3>${t.title}</h3>${t.notes && html`<p>${t.notes}</p>`}<div class="tags"><span class=${'tag pr-' + t.priority}>${t.priority[0].toUpperCase() + t.priority.slice(1)}</span><span class="tag">${t.assignee[0].toUpperCase() + t.assignee.slice(1)}</span>${t.due_date && html`<span class=${'tag' + (t.due_date < today() && k !== 'done' ? ' late' : '')}>${t.due_date < today() && k !== 'done' ? 'Overdue: ' : 'Due '}${fmtDate(t.due_date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>`}<${Sample} on=${t.sample} /></div>
        <div class="row tight"><select aria-label=${`Move ${t.title}`} value=${k} onChange=${(e) => move(t, e.currentTarget.value, null)}>${COLS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><${Btn} kind="ghost" icon="edit" label=${`Edit ${t.title}`} onClick=${() => setEdit(t)} /><${Btn} kind="ghost" icon="trash" label=${`Delete ${t.title}`} onClick=${() => del(t)} /></div></div></article>`)}
      ${!list.length && html`<p class="drop-hint">${k === 'done' ? 'Finished tasks land here, with a little confetti.' : k === 'doing' ? 'Drag a task here when you start it.' : 'Nothing left to start. Lovely!'}</p>`}</section>`; })}</div>
    ${edit && html`<${Modal} title=${edit.id ? 'Edit task' : 'Add task'} onClose=${() => setEdit(null)}><${Form} fields=${FIELDS} initial=${edit} onSave=${save} onCancel=${() => setEdit(null)} submit="Save task" /><//>`}`;
}
