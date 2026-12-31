// Invitation templates. The page is 1000 x 1400 units.
let n = 0;
const t = (text, y, size, font, color, o = {}) => ({ id: 't' + ++n, type: 'text', text, x: 120, y, w: 760, h: 60, size, font, color, align: 'center', bold: false, italic: false, spacing: 0, line: 1.25, ...o });
const div = (y, color, o = {}) => ({ id: 'd' + ++n, type: 'divider', x: 350, y, w: 300, h: 30, color, ...o });
const CG = 'Cormorant Garamond', GV = 'Great Vibes', CZ = 'Cinzel', PF = 'Playfair Display', MU = 'Mulish';

export const TEMPLATES = [
  {
    key: 'royal', name: 'Royal Maroon',
    background: { type: 'gradient', color: '#6b1430', color2: '#3f0a1c', photo: '', veil: 0.4, ornament: 'mandala', ornamentColor: '#d9b35f' },
    elements: [
      t('TOGETHER WITH THEIR FAMILIES', 215, 28, CZ, '#f0dcae', { spacing: 5 }),
      t('{{bride}}', 300, 130, GV, '#f6e3b4'), t('&', 470, 70, CG, '#e6c67c', { italic: true }), t('{{groom}}', 545, 130, GV, '#f6e3b4'),
      div(730, '#d9b35f'),
      t('Dear {{guest}}, please join us as we begin our life together', 785, 38, CG, '#fff6e3', { italic: true, x: 180, w: 640 }),
      t('{{date}}', 925, 42, CZ, '#f6e3b4'), t('{{time}}', 992, 28, CZ, '#fff6e3'),
      t('{{venue}}', 1065, 42, CG, '#f6e3b4', { bold: true }), t('{{address}}', 1125, 28, MU, '#fff6e3', { x: 200, w: 600 }),
    ],
  },
  {
    key: 'floral', name: 'Pastel Garden',
    background: { type: 'gradient', color: '#fff9f5', color2: '#fbe6e4', photo: '', veil: 0.4, ornament: 'floral', ornamentColor: '#d98c97' },
    elements: [
      t('With joyful hearts', 270, 56, CG, '#7c3a4a', { italic: true }),
      t('{{bride}} & {{groom}}', 370, 112, GV, '#8b2942', { line: 1.1 }),
      t('invite {{guest}} to celebrate their wedding', 660, 38, CG, '#5e3a42', { x: 200, w: 600 }),
      div(780, '#c78a5a'),
      t('{{date}}', 840, 44, PF, '#8b2942'), t('{{time}}', 905, 34, MU, '#5e3a42'),
      t('{{venue}}', 975, 42, PF, '#8b2942'), t('{{address}}', 1035, 28, MU, '#5e3a42', { x: 220, w: 560 }),
    ],
  },
  {
    key: 'arch', name: 'Ivory Palace',
    background: { type: 'solid', color: '#fffaf0', color2: '#f3e3c3', photo: '', veil: 0.4, ornament: 'arch', ornamentColor: '#b8893b' },
    elements: [
      t('THE WEDDING OF', 330, 30, CZ, '#7a5a20', { spacing: 8 }),
      t('{{bride}}', 400, 92, PF, '#6b1430'), t('and', 530, 46, CG, '#7a5a20', { italic: true }), t('{{groom}}', 590, 92, PF, '#6b1430'),
      div(735, '#b8893b'),
      t('{{date}}', 790, 38, CZ, '#4a2a1c'), t('{{time}}', 852, 30, CZ, '#4a2a1c'),
      t('{{venue}}', 925, 44, PF, '#6b1430'), t('{{address}}', 990, 28, MU, '#4a2a1c', { x: 230, w: 540 }),
      t('We look forward to welcoming you, {{guest}}', 1115, 34, CG, '#7a5a20', { italic: true, x: 200, w: 600 }),
    ],
  },
  {
    key: 'marigold', name: 'Marigold Mandap',
    background: { type: 'gradient', color: '#fff6da', color2: '#ffe3a6', photo: '', veil: 0.4, ornament: 'marigold', ornamentColor: '#e07b1a' },
    elements: [
      t('YOU ARE INVITED', 330, 32, CZ, '#8a3b0c', { spacing: 6 }),
      t('{{bride}} & {{groom}}', 400, 116, GV, '#8b1e2d', { line: 1.1 }),
      t('Our celebrations', 710, 48, PF, '#8a3b0c'), t('{{events}}', 785, 34, MU, '#5a2a10', { line: 1.6 }),
      div(1080, '#c2620f'), t('{{city}}', 1130, 40, CZ, '#8b1e2d'),
    ],
  },
  {
    key: 'minimal', name: 'Modern Minimal',
    background: { type: 'solid', color: '#ffffff', color2: '#eeeeee', photo: '', veil: 0.4, ornament: 'none', ornamentColor: '#6b1430' },
    elements: [
      t('{{bride}}\n{{groom}}', 180, 130, CG, '#2a1a1e', { align: 'left', line: 1.05 }),
      { ...div(520, '#6b1430'), x: 120, w: 180 },
      t('{{date}}', 600, 40, MU, '#2a1a1e', { align: 'left' }), t('{{time}}', 660, 34, MU, '#5c4a4f', { align: 'left' }),
      t('{{venue}}', 780, 40, MU, '#2a1a1e', { align: 'left', bold: true }), t('{{address}}', 840, 30, MU, '#5c4a4f', { align: 'left' }),
      t('{{guest}}, we would love you to be there.', 1130, 46, CG, '#6b1430', { align: 'left', italic: true }),
    ],
  },
  {
    key: 'midnight', name: 'Midnight Sangeet',
    background: { type: 'gradient', color: '#13294b', color2: '#0b1530', photo: '', veil: 0.4, ornament: 'frame', ornamentColor: '#e0c17a' },
    elements: [
      t('AN EVENING OF LOVE AND MUSIC', 200, 28, CZ, '#e0c17a', { spacing: 4 }),
      { id: 'photo1', type: 'photo', x: 340, y: 290, w: 320, h: 320, shape: 'circle', photo: '', color: '#e0c17a' },
      t('{{bride}} & {{groom}}', 660, 92, GV, '#fbeecb', { line: 1.1 }),
      t('{{date}}', 930, 40, PF, '#ffffff'), t('{{time}}', 990, 34, MU, '#e8e4d8'),
      t('{{venue}}', 1060, 42, PF, '#fbeecb'), t('{{address}}', 1120, 28, MU, '#e8e4d8', { x: 200, w: 600 }),
    ],
  },
];
export const fromTemplate = (tpl) => JSON.parse(JSON.stringify({ background: tpl.background, elements: tpl.elements }));
