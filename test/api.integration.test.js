import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Patient from '../src/models/Patient.js';
import Doctor from '../src/models/Doctor.js';
import Appointment from '../src/models/Appointment.js';
import AuditLog from '../src/models/AuditLog.js';

const mongoTestUri = process.env.MONGO_TEST_URI;
if (mongoTestUri) {
  const uri = new URL(mongoTestUri);
  uri.pathname = `/hospital_management_api_test_${randomUUID().replace(/-/g, '')}`;
  process.env.MONGO_URI = uri.toString();
  process.env.MONGODB_USERNAME = '';
  process.env.MONGODB_PASSWORD = '';
} else {
  process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/hospital_management_api_test_skipped';
}
process.env.JWT_SECRET ??= 'test-only-secret-that-is-long-enough-for-the-api';

const { default: app } = await import('../src/app.js');

test('auth, staff, patients, schedules, and concurrent appointment booking', {
  skip: !mongoTestUri && 'Set MONGO_TEST_URI to run MongoDB integration tests.'
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Patient.init(), Doctor.init(), Appointment.init(), AuditLog.init()]);

  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { response, body: response.status === 204 ? undefined : await response.json() };
  }

  const admin = await User.create({
    name: 'Test Admin',
    email: `admin-${randomUUID()}@example.test`,
    passwordHash: 'A-long-test-password-123!',
    role: 'admin'
  });
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: admin.email, password: 'A-long-test-password-123!' }
  });
  assert.equal(login.response.status, 200);
  const adminToken = login.body.data.accessToken;

  const receptionistResult = await request('/api/users', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Test Receptionist',
      email: `reception-${randomUUID()}@example.test`,
      password: 'A-long-test-password-456!',
      role: 'receptionist'
    }
  });
  assert.equal(receptionistResult.response.status, 201);
  const receptionistLogin = await request('/api/auth/login', {
    method: 'POST',
    body: {
      email: receptionistResult.body.data.email,
      password: 'A-long-test-password-456!'
    }
  });
  const receptionistToken = receptionistLogin.body.data.accessToken;
  assert.equal((await request('/api/users', { method: 'POST', token: receptionistToken, body: {} })).response.status, 403);

  const doctorUser = await User.create({
    name: 'Test Doctor',
    email: `doctor-${randomUUID()}@example.test`,
    passwordHash: 'A-long-test-password-789!',
    role: 'doctor'
  });
  const appointmentDate = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
  appointmentDate.setUTCHours(9, 0, 0, 0);
  const doctorResult = await request('/api/doctors', {
    method: 'POST',
    token: adminToken,
    body: {
      userId: doctorUser.id,
      department: 'General Medicine',
      specialization: 'General Medicine',
      qualifications: ['MBBS'],
      consultationFee: 500,
      weeklySchedule: [{
        dayOfWeek: appointmentDate.getUTCDay(),
        startMinute: 540,
        endMinute: 660,
        slotMinutes: 30
      }]
    }
  });
  assert.equal(doctorResult.response.status, 201);
  const overlappingSchedule = await request(`/api/doctors/${doctorResult.body.data._id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      weeklySchedule: [
        { dayOfWeek: appointmentDate.getUTCDay(), startMinute: 540, endMinute: 600, slotMinutes: 20 },
        { dayOfWeek: appointmentDate.getUTCDay(), startMinute: 580, endMinute: 640, slotMinutes: 20 }
      ]
    }
  });
  assert.equal(overlappingSchedule.response.status, 400);

  const patientResult = await request('/api/patients', {
    method: 'POST',
    token: adminToken,
    body: {
      firstName: 'Synthetic',
      lastName: 'Patient',
      dateOfBirth: '1990-04-05',
      gender: 'undisclosed',
      mobile: '+15555550123',
      allergies: ['Synthetic test entry'],
      medicalHistory: 'Synthetic test record'
    }
  });
  assert.equal(patientResult.response.status, 201);
  const duplicateResult = await request('/api/patients', {
    method: 'POST',
    token: adminToken,
    body: {
      firstName: 'Possible',
      lastName: 'Duplicate',
      dateOfBirth: '1990-04-05',
      gender: 'undisclosed',
      mobile: '+15555550123'
    }
  });
  assert.equal(duplicateResult.response.status, 409);
  assert.equal(duplicateResult.body.error.code, 'POSSIBLE_DUPLICATE');

  const appointmentRequest = {
    method: 'POST',
    token: receptionistToken,
    body: {
      patientId: patientResult.body.data._id,
      doctorId: doctorResult.body.data._id,
      startsAt: appointmentDate.toISOString(),
      reason: 'Synthetic appointment'
    }
  };
  const bookingResults = await Promise.all([
    request('/api/appointments', appointmentRequest),
    request('/api/appointments', appointmentRequest)
  ]);
  assert.deepEqual(bookingResults.map(({ response }) => response.status).sort(), [201, 409]);
  const createdAppointment = bookingResults.find(({ response }) => response.status === 201).body.data;

  const doctorLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: doctorUser.email, password: 'A-long-test-password-789!' }
  });
  const doctorToken = doctorLogin.body.data.accessToken;
  const ownAppointments = await request('/api/appointments', { token: doctorToken });
  assert.equal(ownAppointments.response.status, 200);
  assert.equal(ownAppointments.body.data.length, 1);
  assert.equal(ownAppointments.body.data[0].patientId.allergies, undefined);
  assert.equal((await request('/api/patients', { token: receptionistToken })).body.data[0].allergies, undefined);

  assert.equal((await request(`/api/appointments/${createdAppointment._id}/status`, {
    method: 'PATCH',
    token: receptionistToken,
    body: { status: 'checked_in' }
  })).response.status, 200);
  assert.equal((await request(`/api/appointments/${createdAppointment._id}/status`, {
    method: 'PATCH',
    token: doctorToken,
    body: { status: 'in_consultation' }
  })).response.status, 200);
  assert.equal((await request(`/api/appointments/${createdAppointment._id}/status`, {
    method: 'PATCH',
    token: doctorToken,
    body: { status: 'completed' }
  })).response.status, 200);
  assert.equal((await request('/api/appointments', appointmentRequest)).response.status, 201);
  assert.equal((await request('/api/auth/logout', { method: 'POST', token: adminToken })).response.status, 204);
  assert.equal((await request('/api/patients', { token: adminToken })).response.status, 401);
});
