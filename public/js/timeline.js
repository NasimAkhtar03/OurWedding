import { html, useState, usePlan, useAct, ask, copy, Btn, Head, Modal, Form, Empty } from './core.js';
import { fmtDate, fmtTime, fmtTimes, eventVenue, timelineOf } from './shared/calc.js';

export function Timeline() {
  const { plan } = usePlan(), act = useAct();
  const main = plan.events.find((e) => e.is_main) || plan.events[0];
  const [sel, setSel] = useState(null), [edit, setEdit] = useState(null);
  const cur = plan.events.find((e) => e.id === sel) || main;
  if (!cur) return html`<${Head} title="Day-of timeline" /><${Empty} title="Add an event first" text="Each event gets its own hour-by-hour plan."><a class="btn primary" href="#/plan/venues">Go to events</a><//>`;
  const items = timelineOf(plan.timeline, cur.id), v = eventVenue(cur, plan.venues), open = items.filter((i) => !i.owner).length;
  const owners = [...new Set([plan.wedding.bride_name || 'Bride', plan.wedding.groom_name || 'Groom', ...plan.timeline.map((i) => i.owner)].filter(Boolean))];
  const fields = [
    { k: 'title', label: 'What happens', required: true, max: 200 }, { k: 'time', label: 'Time', type: 'time', required: true, half: true },
    { k: 'event_id', label: 'Event', type: 'select', options: plan.events.map((e) => [e.id, e.name]), half: true }, { k: 'next_day', label: 'After midnight (the next day)', type: 'check' },
    { k: 'owner', label: 'Who is responsible', max: 100, half: true, list: owners }, { k: 'phone', label: 'Their phone', type: 'tel', max: 30, half: true }, { k: 'notes', label: 'Notes', type: 'area', max: 1000 },
  ];
  const save = async (x) => { if (await act(edit.id ? 'PATCH' : 'POST', '/plan/timeline' + (edit.id ? '/' + edit.id : ''), x, 'Saved')) setEdit(null); };
  const del = async (i) => { if (await ask({ title: `Delete ${i.title}?`, text: 'It will be removed from this timeline.' })) act('DELETE', '/plan/timeline/' + i.id, null, 'Deleted'); };
  const text = () => [`${cur.name}${cur.date ? ', ' + fmtDate(cur.date) : ''}${v ? ' at ' + v.name : ''}`, '', ...items.map((i) => `${fmtTime(i.time)}${i.next_day ? ' (next day)' : ''}: ${i.title}${i.owner ? ` (${[i.owner, i.phone].filter(Boolean).join(', ')})` : ''}${i.notes ? '\n   ' + i.notes : ''}`)].join('\n');
  return html`<${Head} title="Day-of timeline" text="The hour-by-hour plan for each event. Guests never see this.">
      <${Btn} icon="copy" disabled=${!items.length} onClick=${() => copy(text(), 'Timeline copied. Paste it into WhatsApp.')}>Copy<//><${Btn} disabled=${!items.length} onClick=${() => print()}>Print<//><${Btn} kind="primary" icon="plus" onClick=${() => setEdit({ event_id: cur.id })}>Add step<//><//>
    <div class="tabs" role="group" aria-label="Choose an event">${plan.events.map((e) => html`<button aria-pressed=${e.id === cur.id} onClick=${() => setSel(e.id)}>${e.name}</button>`)}</div>
    <section class="card"><h2>${cur.name}</h2><p class="muted">${[cur.date ? fmtDate(cur.date) : 'Date not set', fmtTimes(cur) || 'time not set', v?.name].filter(Boolean).join(' · ')}</p>
      ${open > 0 && html`<p class="allergy">${open} ${open === 1 ? 'step has' : 'steps have'} no one responsible yet.</p>`}
      ${!items.length ? html`<${Empty} title=${`No timeline for ${cur.name} yet`} text=${cur.start_time ? 'Start with a suggested plan built around your event times, then change anything you like.' : 'Set the start time of this event to get a suggested plan, or add your own steps.'}>
          ${cur.start_time ? html`<${Btn} kind="primary" onClick=${() => act('POST', '/plan/timeline/suggest', { event_id: cur.id }, 'Suggested timeline added')}>Suggest a timeline<//>` : html`<a class="btn" href="#/plan/venues">Set the event time</a>`}<//>`
        : html`<ol class="timeline">${items.map((i) => html`<li key=${i.id} class=${i.done ? 'done' : ''}><time>${fmtTime(i.time)}${i.next_day ? html`<small>next day</small>` : ''}</time>
          <div class="grow"><h3>${i.title}</h3><p>${i.owner ? html`<strong>${i.owner}</strong>${i.phone && html` · <a href=${'tel:' + i.phone.replace(/[^+\d]/g, '')}>${i.phone}</a>`}` : html`<span class="tag pr-medium">No one chosen yet</span>`}</p>${i.notes && html`<p class="muted pre">${i.notes}</p>`}</div>
          <div class="row tight nowrap"><label class="check"><input type="checkbox" checked=${!!i.done} aria-label=${`${i.title} is done`} onChange=${(e) => act('PATCH', '/plan/timeline/' + i.id, { done: e.currentTarget.checked })} /><span>Done</span></label><${Btn} kind="ghost" icon="edit" label=${`Edit ${i.title}`} onClick=${() => setEdit(i)} /><${Btn} kind="ghost" icon="trash" label=${`Delete ${i.title}`} onClick=${() => del(i)} /></div></li>`)}</ol>`}</section>
    ${edit && html`<${Modal} title=${edit.id ? 'Edit step' : 'Add step'} onClose=${() => setEdit(null)}><${Form} fields=${fields} initial=${edit} submit="Save step" onSave=${save} onCancel=${() => setEdit(null)} /><//>`}`;
}
