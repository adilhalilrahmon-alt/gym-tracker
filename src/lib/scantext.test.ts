import { parseScans } from './scantext';

// Made-up results.
describe('parseScans', () => {
  it('reads one scan per line', () => {
    expect(parseScans('2026-03-01 190 lb 24.0% fat ALMI 8.1\n2026-06-02, 81.6 kg, 20.5%', '2026-07-01')).toEqual([
      { date: '2026-03-01', bodyFat: 24, method: 'dexa', weight: 190, almi: 8.1 },
      { date: '2026-06-02', bodyFat: 20.5, method: 'dexa', weight: 179.9 },
    ]);
  });
  it('reads a report spread over lines', () => {
    expect(parseScans('DEXA scan March 1, 2026\nTotal weight 190.2 lbs\nBody fat 24.1 %\nALMI (kg/m2): 8.05', '2026-07-01')).toEqual([{ date: '2026-03-01', bodyFat: 24.1, method: 'dexa', weight: 190.2, almi: 8.05 }]);
  });
  it('skips what it can\'t trust', () => {
    expect(parseScans('24% fat', '2026-07-01')).toEqual([]);
    expect(parseScans('2027-01-01 24%', '2026-07-01')).toEqual([]);
  });
});
