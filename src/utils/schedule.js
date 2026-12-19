import { httpError } from './http.js';

const slotHoldingStatuses = new Set(['booked', 'confirmed', 'checked_in', 'in_consultation']);

export function buildSlotKey(doctorId, startsAt) {
  return `${doctorId}:${new Date(startsAt).toISOString()}`;
}

export function isScheduledSlot(doctor, startsAt) {
  const date = new Date(startsAt);
  const dayOfWeek = date.getUTCDay();
  const minuteOfDay = date.getUTCHours() * 60 + date.getUTCMinutes();
  const slots = doctor.weeklySchedule.filter((item) => item.dayOfWeek === dayOfWeek);

  if (!slots.length || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0) {
    return false;
  }

  return slots.some((slot) => minuteOfDay >= slot.startMinute
    && minuteOfDay + slot.slotMinutes <= slot.endMinute
    && (minuteOfDay - slot.startMinute) % slot.slotMinutes === 0);
}

export function assertScheduledSlot(doctor, startsAt) {
  if (!isScheduledSlot(doctor, startsAt)) {
    throw httpError(400, 'The selected time is not an available doctor appointment slot.');
  }
}

export function assertAppointmentTransition(current, next) {
  const transitions = {
    booked: ['confirmed', 'checked_in', 'cancelled', 'rescheduled', 'no_show'],
    confirmed: ['checked_in', 'cancelled', 'rescheduled', 'no_show'],
    checked_in: ['in_consultation', 'cancelled'],
    in_consultation: ['completed'],
    completed: [],
    cancelled: [],
    rescheduled: [],
    no_show: []
  };

  if (!transitions[current]?.includes(next)) {
    throw httpError(409, `Cannot change appointment status from ${current} to ${next}.`);
  }
}

export function holdsAppointmentSlot(status) {
  return slotHoldingStatuses.has(status);
}
