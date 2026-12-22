import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLine, readPlot } from '../src/core/plot.mjs';

test('numbers are found in the formats sketches use', () => {
  for (const [line, want] of [
    ['23.5', [['', 23.5]]],
    [
      '1,-2,3e2',
      [
        ['', 1],
        ['', -2],
        ['', 300],
      ],
    ],
    [
      '1\t2',
      [
        ['', 1],
        ['', 2],
      ],
    ],
    [
      'temp:21.5,hum:40',
      [
        ['temp', 21.5],
        ['hum', 40],
      ],
    ],
    [
      'Humidity: 40.10%  Temperature = 21',
      [
        ['Humidity', 40.1],
        ['Temperature', 21],
      ],
    ],
    ['M2 cm 20\r', [['M2 cm', 20]]],
    ['ready', []],
    ['took 5 of 10 steps', []],
    ['version 1.2.3', []],
  ])
    assert.deepEqual(readLine(line), want, line);
});
test('lines become curves, with gaps, and an unfinished line waits', () => {
  assert.deepEqual(readPlot('start\na:1 b:2\na:3\n4'), {
    names: ['a', 'b'],
    rows: [
      [1, 2],
      [3, null],
    ],
  });
  assert.equal(readPlot('1\n'.repeat(1000)).rows.length, 400);
});
