import test from 'node:test';
import assert from 'node:assert/strict';
import { assertAppointmentTransition, buildSlotKey, isScheduledSlot } from '../src/utils/schedule.js';

const doctor = {
  weeklySchedule: [{ dayOfWeek: 1, startMinute: 540, endMinute: 600, slotMinutes: 20 }]
};

test('accepts only exact scheduled UTC appointment slots', () => {
  assert.equal(isScheduledSlot(doctor, '2026-12-21T09:00:00.000Z'), true);
  assert.equal(isScheduledSlot(doctor, '2026-12-21T09:20:00.000Z'), true);
  assert.equal(isScheduledSlot(doctor, '2026-12-21T09:10:00.000Z'), false);
  assert.equal(isScheduledSlot(doctor, '2026-12-21T09:40:30.000Z'), false);
  assert.equal(isScheduledSlot(doctor, '2026-12-22T09:00:00.000Z'), false);
});

test('supports separate non-overlapping schedule blocks on the same weekday', () => {
  const splitShiftDoctor = {
    weeklySchedule: [
      { dayOfWeek: 1, startMinute: 540, endMinute: 600, slotMinutes: 20 },
      { dayOfWeek: 1, startMinute: 780, endMinute: 840, slotMinutes: 20 }
    ]
  };
  assert.equal(isScheduledSlot(splitShiftDoctor, '2026-12-21T13:00:00.000Z'), true);
});

test('generates stable slot keys for MongoDB duplicate-booking protection', () => {
  assert.equal(
    buildSlotKey('doctor-id', '2026-12-21T09:00:00.000Z'),
    'doctor-id:2026-12-21T09:00:00.000Z'
  );
});

test('allows valid appointment transitions and rejects invalid transitions', () => {
  assert.doesNotThrow(() => assertAppointmentTransition('booked', 'checked_in'));
  assert.throws(() => assertAppointmentTransition('completed', 'checked_in'), { status: 409 });
});
