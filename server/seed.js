import { code } from './security.js';
import { TEMPLATES, fromTemplate } from '../public/js/shared/templates.js';
import { today } from '../public/js/shared/calc.js';

const inDays = (d) => new Date(Date.parse(today()) + d * 86400e3).toISOString().slice(0, 10);

// [title, assignee, priority, days before the wedding]
const TASKS = [
  ['Agree the overall budget', 'both', 'high', 240], ['Draft the guest list', 'both', 'high', 220],
  ['Choose the wedding date', 'both', 'high', 210], ['Book the venues', 'both', 'high', 200],
  ['Book the priest or officiant', 'groom', 'high', 180], ['Book the photographer and videographer', 'both', 'high', 170],
  ['Choose the caterer', 'both', 'high', 150], ['Book the decorator', 'bride', 'medium', 140],
  ['Shop for the bridal outfits', 'bride', 'high', 130], ['Shop for the groom’s outfits', 'groom', 'medium', 110],
  ['Buy wedding jewellery and rings', 'both', 'medium', 100], ['Book the makeup and hair artist', 'bride', 'medium', 100],
  ['Book the mehendi artist', 'bride', 'medium', 90], ['Plan the sangeet music and performances', 'both', 'medium', 80],
  ['Design and send the invitations', 'both', 'high', 60], ['Arrange stay and travel for outstation guests', 'groom', 'medium', 50],
  ['Finalise the menus', 'both', 'medium', 40], ['Order wedding favours', 'bride', 'low', 35],
  ['Follow up on missing RSVPs', 'both', 'medium', 21], ['Register the marriage paperwork', 'both', 'medium', 20],
  ['Confirm final numbers with the caterer', 'groom', 'high', 10], ['Pack for the honeymoon', 'both', 'low', 5],
];

export function seed(db) {
  if (db.get('SELECT 1 FROM wedding')) return;
  db.tx(() => {
    db.insert('wedding', {
      id: 1, style: 'Royal Indian with soft florals', colors: 'Maroon, gold and ivory', guest_estimate: 250, total_budget: 2500000,
      welcome: 'We cannot wait to celebrate with you.',
    });
    const ev = [
      ['Haldi', 'Yellow or white, something comfortable', 'Turmeric, flowers and plenty of laughter.'],
      ['Mehendi', 'Bright florals', 'Henna, music and chaat.'],
      ['Sangeet', 'Festive Indian or cocktail', 'An evening of song and dance.'],
      ['Wedding', 'Traditional Indian', 'The ceremony, followed by a meal together.'],
      ['Reception', 'Formal', 'Dinner and blessings.'],
    ].map(([name, dress_code, description], i) => db.insert('events', { name, dress_code, description, position: i, is_main: name === 'Wedding' ? 1 : 0 }));
    TASKS.forEach(([title, assignee, priority, lead_days], i) => db.insert('tasks', { title, assignee, priority, lead_days, position: i }));
    const s = { sample: 1 };

    // Everything below is sample data, removable in one click.
    db.insert('tasks', { title: 'Visit two palace venues', status: 'doing', assignee: 'both', priority: 'high', due_date: inDays(5), position: -2, ...s });
    db.insert('tasks', { title: 'Call the florist for a quote', status: 'todo', assignee: 'bride', priority: 'medium', due_date: inDays(12), position: -1, ...s });
    db.insert('tasks', { title: 'Make a shared planning folder', status: 'done', assignee: 'groom', priority: 'low', position: 0, ...s });

    db.insert('venues', { name: 'Gulmohar Palace', address: '12 Lake Road', capacity: 300, price: 650000, notes: 'Courtyard mandap, 20 guest rooms, parking for 80 cars.', is_final: 1, ...s });
    db.insert('venues', { name: 'The Ivory Lawns', address: '4 Garden Avenue', capacity: 450, price: 480000, notes: 'Open lawn. Needs a rain plan.', ...s });
    db.insert('venues', { name: 'Chandni Banquet Hall', address: '88 Station Road', capacity: 120, price: 220000, notes: 'Air-conditioned and close to the station.', ...s });

    const guests = [
      ['Asha Sample', 'bride', 'Sample family A', 4, 'veg', 'accepted', 4, ''], ['Rohan Sample', 'groom', 'Sample family B', 2, 'non-veg', 'accepted', 2, 'Peanuts'],
      ['Meera Sample', 'bride', 'Sample family A', 3, 'jain', 'pending', 0, ''], ['Kabir Sample', 'groom', 'Sample friends', 1, 'non-veg', 'declined', 0, ''],
      ['Zoya Sample', 'bride', 'Sample friends', 2, 'veg', 'accepted', 2, ''], ['Dev Sample', 'groom', 'Sample family B', 5, 'veg', 'pending', 0, ''],
    ];
    guests.forEach(([name, side, family_group, party_size, food, status, attending, allergies], i) => {
      const id = db.insert('guests', { name, side, family_group, party_size, food, allergies, code: code(), ...s });
      ev.filter((_, j) => i % 2 === 0 || j >= 2).forEach((event_id) => db.insert('invites', { guest_id: id, event_id, status, attending }));
    });

    const c1 = db.insert('caterers', { name: 'Saffron Table Caterers', price_per_plate: 950, notes: 'Includes live chaat counter.', ...s });
    db.insert('caterers', { name: 'Green Leaf Kitchen', price_per_plate: 700, notes: 'Vegetarian and Jain only.', ...s });
    ev.forEach((event_id, i) => db.insert('catering', { event_id, caterer_id: c1, price_per_plate: i < 2 ? 600 : 950, extra_cost: 0 }));
    const dishes = [
      ['starters', 'Paneer tikka', 'veg', 'Dairy'], ['starters', 'Murgh malai kebab', 'non-veg', 'Dairy, nuts'], ['mains', 'Dal makhani', 'veg', 'Dairy'],
      ['mains', 'Jain shahi sabzi', 'jain', 'Nuts'], ['mains', 'Vegetable biryani', 'vegan', ''], ['desserts', 'Gulab jamun', 'veg', 'Dairy, gluten'],
      ['desserts', 'Coconut barfi', 'vegan', ''], ['drinks', 'Rose sherbet', 'vegan', ''], ['drinks', 'Masala chai', 'veg', 'Dairy'],
    ];
    for (const [category, name, diet, allergens] of dishes) db.insert('dishes', { event_id: ev[3], category, name, diet, allergens, ...s });

    const budget = [
      ['Venue', 'Venue hire', 700000, 650000, 200000, 20, 0], ['Catering', 'Food for all events', 600000, 0, 0, 45, 1],
      ['Decor', 'Flowers and lighting', 350000, 380000, 100000, 30, 0], ['Photography', 'Photo and film', 200000, 180000, 60000, 14, 0],
      ['Outfits', 'Bridal and groom outfits', 300000, 145000, 145000, 0, 0], ['Music', 'Sangeet DJ', 80000, 75000, 0, 9, 0],
    ];
    for (const [category, title, planned, actual, paid, d, from_catering] of budget)
      db.insert('budget', { category, title, planned, actual, paid, due_date: d ? inDays(d) : '', from_catering, ...s });

    db.insert('designs', { name: 'Royal Maroon', design: JSON.stringify(fromTemplate(TEMPLATES[0])), is_live: 1 });
  });
}

export const SAMPLE_TABLES = ['tasks', 'guests', 'dishes', 'caterers', 'budget', 'venues', 'events', 'designs'];
export function removeSample(db) {
  db.tx(() => {
    db.run('DELETE FROM catering WHERE caterer_id IN (SELECT id FROM caterers WHERE sample=1)');
    for (const t of SAMPLE_TABLES) db.run(`DELETE FROM ${t} WHERE sample=1`);
  });
}
