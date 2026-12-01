'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const generated = path.join(__dirname, 'schedule-data');
fs.mkdirSync(generated, {recursive: true});
for (const file of ['week-modes.js', 'school-timetable.js', 'duty-fields.js', 'written-duties.js']) {
  fs.copyFileSync(path.join(__dirname, '..', file), path.join(generated, file));
}
const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const slots = index.match(/^const SLOTS=.*$/m)?.[0];
const remote = index.match(/^const G=\{[\s\S]*?^S\.sort\([^\n]+\);$/m)?.[0];
if (!slots || !remote) throw new Error('Cannot locate the approved remote timetable');
const data = vm.runInNewContext(slots + '\n' + remote + '\nJSON.stringify(S)', {}, {timeout: 1000});
if (!JSON.parse(data).length) throw new Error('The approved remote timetable is empty');
fs.writeFileSync(path.join(generated, 'remote.json'), data);
