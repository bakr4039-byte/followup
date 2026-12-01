'use strict';

const {createHash} = require('node:crypto');
const T = require('./schedule-data/school-timetable');
const D = require('./schedule-data/duty-fields');
const W = require('./schedule-data/written-duties');
const WeekModes = require('./schedule-data/week-modes');
const remote = require('./schedule-data/remote.json');

function startMinute(range) {
  const time = /^(\d{1,2}):([0-5]\d)/.exec(range || '');
  if (!time || Number(time[1]) > 23) return null;
  const hour = Number(time[1]);
  return (hour < 6 && time[1].length === 1 ? hour + 12 : hour) * 60 + Number(time[2]);
}

function dueEvents({date, day, minute, mode, onsite, coverage, substitutions, duties}) {
  if (!['onsite', 'remote'].includes(mode)) return [];
  const events = [];
  const add = (kind, id, name, range, details) => {
    const start = startMinute(range);
    if (name && start !== null && start - minute === 5) events.push({kind, id, name, range, details});
  };
  const sessions = mode === 'onsite' ? T.onsiteSessions(onsite) : T.remoteSessions(remote);
  for (const session of sessions) {
    if (session.day !== day) continue;
    if (mode === 'remote' && ['cancelled', 'merged'].includes(substitutions?.exceptions?.[session.id]?.kind)) continue;
    const name = (mode === 'onsite' ? coverage?.[day]?.assignments?.[session.id] :
      substitutions?.map?.[session.id]?.t) || session.teacher;
    const classId = session.classIds[0];
    const range = T.periodTime(mode, session.period, classId, substitutions?.times?.[session.id]);
    add('lesson', session.id, name, range,
      [session.subject, T.classLabel(mode, classId, onsite)].filter(Boolean).join(' · '));
  }
  if (mode === 'onsite' && duties) {
    for (const cell of D.dayCells(W.decode(duties), date, day)) {
      add('duty', cell.key, cell.canonical, T.onsiteDutyTime(cell.part) || cell.time,
        [cell.title, cell.place].filter(Boolean).join(' · '));
    }
  }
  return events;
}

async function dispatch(db, sentAt, tick) {
  const now = new Date(tick);
  if (!Number.isFinite(now.getTime()) || Date.now() - now.getTime() >= 5 * 60000) return;
  const clock = new Date(now.getTime() + 3 * 3600000);
  const day = clock.getUTCDay();
  const minute = clock.getUTCHours() * 60 + clock.getUTCMinutes();
  if (day > 4 || minute >= 23 * 60) return;
  const date = clock.toISOString().slice(0, 10);
  clock.setUTCDate(clock.getUTCDate() - day);
  const week = clock.toISOString().slice(0, 10);
  const modeDoc = (await db.doc('weekModes/' + week).get()).data();
  const mode = WeekModes.dayMode({[week]: modeDoc}, week, day);
  if (!['onsite', 'remote'].includes(mode)) return;

  const paths = mode === 'onsite' ?
    ['config/subs-onsite-data', 'config/subs-onsite-coverage-' + week, 'config/subs-duty-written'] :
    ['config/subs-' + week];
  const snaps = await db.getAll(...paths.map(path => db.doc(path)));
  const data = snaps.map(doc => doc.data());
  const schedule = mode === 'onsite' ? {onsite:data[0], coverage:data[1]?.days, duties:data[2]} :
    {substitutions:data[0]};
  const events = dueEvents({date, day, minute, mode, ...schedule});
  if (!events.length) return;

  const profiles = await Promise.all(['teacherProfiles','employeeProfiles'].map(collection =>
    db.collection(collection).where('active','==',true).get()));
  const recipients = new Map();
  for (const {docs} of profiles) {
    for (const doc of docs) {
      const profile = doc.data();
      const key = T.norm(profile.scheduleName || profile.name);
      if (!key || profile.loginDisabled === true) continue;
      if (!recipients.has(key)) recipients.set(key, new Set());
      recipients.get(key).add(doc.id);
    }
  }
  await Promise.all(events.map(async event => {
    const owners = recipients.get(T.norm(event.name));
    if (owners?.size !== 1) return;
    const [owner] = owners;
    const id = createHash('sha256').update([date,event.kind,event.id].join('|')).digest('hex').slice(0,32);
    const title = event.kind === 'lesson' ? 'تذكير بالحصة' : 'تذكير بالمناوبة';
    try {
      await db.doc('staffInbox/' + owner + '/messages/schedule-reminder-' + id).create({
        title, body: (event.details + ' · ' + event.range).slice(0,1000), sender:'system', sentAt
      });
    } catch (error) {
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
    }
  }));
}

module.exports = {dispatch, dueEvents};
