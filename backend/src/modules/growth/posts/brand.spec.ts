import { mostUsed } from './brand';

it('picks the one used most', () => {
  expect(mostUsed(['a', 'b', 'b', null])).toBe('b');
  expect(mostUsed(['a', 'b'])).toBe('a');
  expect(mostUsed([null, undefined])).toBeNull();
});
