-- Migration 012: record the patient's consent with each booking.
--
-- Booking processes health data, which needs explicit consent (GDPR art. 9 /
-- Kosovo Law 06/L-082), and the controller must be able to *show* that it was
-- given (GDPR art. 7(1)). The server already refused bookings without the
-- consent box ticked, but kept no record of it. Now each booking stores when
-- consent was given and which version of the privacy policy it was given to
-- (LAST_UPDATED in content/legal.ts). The language is bookings.locale.
--
-- Older bookings stay NULL: their consent was checked but not recorded, and
-- we don't invent a record after the fact.
--
-- Run in Supabase → SQL Editor BEFORE using the new code, or new bookings fail.

alter table bookings add column if not exists consent_at timestamptz;
alter table bookings add column if not exists consent_policy_version text;
