import {
  chunkTrackingNumbers,
  joinLoadsheetIds,
  loadsheetIdMatchers,
  splitLoadsheetIds,
} from './loadsheet-chunks';

describe('loadsheet chunks', () => {
  it('keeps a small sheet whole', () => {
    expect(chunkTrackingNumbers(['b', 'a'], 40)).toEqual([['a', 'b']]);
    expect(chunkTrackingNumbers([], 40)).toEqual([]);
  });

  it('splits deterministically regardless of input order', () => {
    const tns = Array.from({ length: 95 }, (_, i) => `KI${String(i).padStart(4, '0')}`);
    const a = chunkTrackingNumbers(tns, 40);
    const b = chunkTrackingNumbers([...tns].reverse(), 40);
    expect(a.map((c) => c.length)).toEqual([40, 40, 15]);
    expect(a).toEqual(b);
    expect(a.flat()).toEqual([...tns].sort());
  });

  it('drops duplicates and blanks', () => {
    expect(chunkTrackingNumbers(['x', 'x', '', 'y'], 1)).toEqual([['x'], ['y']]);
  });

  it('splits and joins id lists', () => {
    expect(splitLoadsheetIds('8208822, 8210173')).toEqual(['8208822', '8210173']);
    expect(splitLoadsheetIds(null)).toEqual([]);
    expect(joinLoadsheetIds(['1', '', '2'])).toBe('1,2');
  });

  it('matches an id anywhere in the list', () => {
    expect(loadsheetIdMatchers('5')).toHaveLength(4);
  });
});
