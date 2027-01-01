/**
 * Ready-made occasions and month notes for a shop's calendar. Pure, unit-tested
 * (occasions.spec.ts). Public days repeat every year; Islamic dates and one-off
 * events exist only for the years typed here (moon dates are estimates a
 * workspace can correct). A new year = one more entry in MOON / ONE_OFF / MOOD.
 */
export type OccasionType = 'islamic' | 'public' | 'sales';
export interface Occasion {
  key: string;
  title: string;
  type: OccasionType;
  from: string;
  to: string;
  /** Depends on moon sighting. */
  moon: boolean;
  /** No sale posts. */
  quiet: boolean;
}

type Row = [key: string, title: string, type: OccasionType, from: string, to?: string, flags?: 'moon' | 'quiet' | 'moon quiet'];

/** MM-DD, the same every year. */
const FIXED: Row[] = [
  ['new-year', 'New Year', 'public', '01-01'],
  ['womens-day', "Women's Day", 'public', '03-08'],
  ['health-day', 'World Health Day', 'public', '04-07'],
  ['mental-health', 'World Mental Health Day', 'public', '10-10'],
  ['diabetes-day', 'World Diabetes Day', 'public', '11-14'],
  ['childrens-day', "Children's Day", 'public', '11-20'],
  ['sale-88', '8.8 Sale', 'sales', '08-08'],
  ['sale-99', '9.9 Sale', 'sales', '09-09'],
  ['sale-1010', '10.10 Sale', 'sales', '10-10'],
  ['sale-1111', '11.11 Sale', 'sales', '11-11'],
  ['sale-1212', '12.12 Sale', 'sales', '12-12'],
];
const FIXED_PK: Row[] = [
  ['kashmir-day', 'Kashmir Day', 'public', '02-05'],
  ['pakistan-day', 'Pakistan Day', 'public', '03-23'],
  ['labour-day', 'Labour Day', 'public', '05-01'],
  ['takbeer', 'Youm-e-Takbeer', 'public', '05-28'],
  ['independence', 'Independence Day', 'public', '08-14'],
  ['defence-day', 'Defence Day', 'public', '09-06'],
  ['black-day', 'Kashmir Black Day', 'public', '10-27'],
  ['iqbal-day', 'Iqbal Day', 'public', '11-09'],
  ['aps-day', 'APS remembrance day', 'public', '12-16', undefined, 'quiet'],
  ['quaid-day', 'Quaid-e-Azam Day, Christmas', 'public', '12-25'],
];
const YEARLY: Record<number, Row[]> = {
  2027: [
    ['meraj-jan', 'Shab-e-Meraj (night)', 'islamic', '01-05', undefined, 'moon'],
    ['barat', 'Shab-e-Barat (night)', 'islamic', '01-23', undefined, 'moon'],
    ['ramadan', 'Ramadan', 'islamic', '02-09', '03-09', 'moon'],
    ['ramadan-27', '27th of Ramadan (night)', 'islamic', '03-06', undefined, 'moon'],
    ['chand-raat', 'Chand Raat', 'islamic', '03-09', undefined, 'moon'],
    ['eid-fitr', 'Eid ul-Fitr', 'islamic', '03-10', '03-12', 'moon'],
    ['arafah', 'Day of Arafah', 'islamic', '05-16', undefined, 'moon'],
    ['eid-adha', 'Eid ul-Adha', 'islamic', '05-17', '05-19', 'moon'],
    ['islamic-new-year', 'Islamic New Year', 'islamic', '06-07', undefined, 'moon'],
    ['ashura', 'Ashura', 'islamic', '06-15', '06-16', 'moon quiet'],
    ['chehlum', 'Chehlum', 'islamic', '07-26', undefined, 'moon'],
    ['milad', 'Eid Milad-un-Nabi', 'islamic', '08-15', undefined, 'moon'],
    ['gyarvi', 'Gyarvi Sharif', 'islamic', '09-13', undefined, 'moon'],
    ['meraj-dec', 'Shab-e-Meraj (night)', 'islamic', '12-25', undefined, 'moon'],
    ['psl', 'PSL 12', 'public', '03-18', '05-02'],
  ],
};
const MOOD: Record<number, string[]> = {
  2027: [
    'Wedding season and the rush before Ramadan. Cold, flu and dry skin, New Year health goals. Ramadan stock-up starts late in the month.',
    'Sehri and iftar change the day, more people online late at night. Energy, hydration and digestion. Eid shopping starts in the last two weeks.',
    'Biggest shopping rush in the last 10 days before Eid. Couriers close for Eid, so deliver early. Weddings start again after Eid.',
    'New school session and exam season. Hot weather and pollen. Evenings belong to PSL.',
    'Budget goes to qurbani, so other buying slows. Heat wave: hydration. Couriers close for Eid.',
    'Muharram: no weddings, keep ads quiet. Summer holidays, kids at home, peak heat.',
    'Monsoon: deliveries can be late, hair fall and skin problems. Back to school planning at month end.',
    'Patriotic mood, green and white. Schools reopen: lunch box and kids health. Dengue season.',
    'Normal routine is back, good for new habits. University admissions. Dengue season goes on.',
    'Flu and cough start. Wedding shopping and skin care start. Customers begin to wait for 11.11.',
    'Wedding season peak: glow, hair, gifting. Smog in Punjab: throat and immunity. People stock up on discount.',
    'Wedding season goes on. Winter holidays and overseas family visits. Year-end gifts.',
  ],
};

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
/** The nth weekday (0 = Sunday) of a month. */
function nth(y: number, m: number, weekday: number, n: number): string {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return iso(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

export function occasionsOf(country: string, year: number): Occasion[] {
  const pk = country === 'PK';
  const rows: Row[] = [...FIXED, ...(pk ? [...FIXED_PK, ...(YEARLY[year] ?? [])] : [])];
  const list = rows.map(([key, title, type, from, to, flags]): Occasion => ({
    key: `${year}:${key}`, title, type, from: `${year}-${from}`, to: `${year}-${to ?? from}`, moon: !!flags?.includes('moon'), quiet: !!flags?.includes('quiet'),
  }));
  const moving: Array<[string, string, OccasionType, string]> = [
    ['mothers-day', "Mother's Day", 'public', nth(year, 5, 0, 2)],
    ['fathers-day', "Father's Day", 'public', nth(year, 6, 0, 3)],
    ['black-friday', pk ? 'Blessed Friday' : 'Black Friday', 'sales', nth(year, 11, 5, 4)],
  ];
  for (const [key, title, type, d] of moving) list.push({ key: `${year}:${key}`, title, type, from: d, to: d, moon: false, quiet: false });
  return list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.title.localeCompare(b.title)));
}

export function moodOf(country: string, year: number, month: number): string | null {
  return country === 'PK' ? MOOD[year]?.[month - 1] ?? null : null;
}
