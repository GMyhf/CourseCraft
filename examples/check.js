'use strict';
const assert = require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
require('../data/demo');
const {solve} = require('../src/solver');
const cases = require('./scenarios.json');

// 与网页相同的大一上样例，使用本地数据快照，运行时不发出网络请求。
for (const {name, input, expected} of cases) {
  const {stats, plans, issues} = solve(CourseDemo, CoursePolicy, input);
  const first = plans[0];
  const actual = {
    feasible: stats.feasible,
    limited: stats.limited,
    best: first ? {
      credits: first.credits, courses: first.items.length,
      early: first.early, late: first.late, score: first.score
    } : null
  };
  assert.deepEqual(actual, expected, name);
  console.log('PASS', name, JSON.stringify(actual));
  if (!first) console.log('  ' + issues[0]);
}
