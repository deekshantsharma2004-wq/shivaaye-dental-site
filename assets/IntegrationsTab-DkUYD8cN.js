import{r as e}from"./rolldown-runtime-BLXQ4ufn.js";import{i as t,t as n}from"./vendor-D0RUMPTR.js";import{D as r,g as i,k as a,u as o}from"./index-B7K5IAtA.js";import{Dt as s,Et as c,ct as l,et as u,f as d,i as f,jt as p,k as m,nn as h,o as g,on as _,ot as v,rn as y,t as ee,tn as b,tt as x,yt as S,z as C}from"./backend-5iMKZ4fJ.js";import{h as w}from"./ops-CMonqmDB.js";import{_ as T,a as E,h as D,l as O,n as k,o as A}from"./shared-C_sKcnOC.js";var j=e(t(),1),M=`-- =====================================================================
-- Shivaaye Dental Hospital — Clinic OS — Supabase schema + RLS
-- File: 06_WORKFLOW/supabase-schema.sql
-- Prepared: 2026-12-02 (backend prep round)
-- Reconciled: 2026-12-02 (fix round) — full field diff of every
-- create/update call site vs these tables; added prescriptions
-- "safetyWarnings"/"overrideReason"; backend.js DATE_FIELDS now
-- covers every nullable date/timestamptz column (optInAt, optOutAt,
-- arrivedAt, amcExpiry, reportedAt, fixedAt). SQL still UNVERIFIED
-- (no Postgres on the build VM) — run the runbook verify checklist
-- on the real project before trusting it.
--
-- HOW TO USE (launch day): Supabase Dashboard → SQL Editor → paste this
-- whole file → Run. It is safe to run once on a fresh project.
-- DO NOT run it on a project that already has these tables with data.
--
-- DESIGN DECISIONS (read before changing anything):
-- 1. Column names are QUOTED camelCase ("patientId", "createdAt", ...)
--    because they match the app's record shapes in
--    site/src/lib/backend.js EXACTLY. The existing background-sync code
--    (supabasePush) sends the raw record JSON to PostgREST, so columns
--    must carry the same names or fields would silently drop. A future
--    snake_case refactor would need a mapping layer in backend.js —
--    deliberately NOT done now, so launch stays "paste 2 keys".
-- 2. Every entity table has: "id" text PK (app-generated ids like
--    'BK-XXXX-YYYY'), "createdAt" timestamptz, "deletedAt" timestamptz
--    (soft delete — medical records are never hard-deleted), plus a
--    server-managed updated_at + trigger (client never sends it).
-- 2b. "patientId" columns are plain text WITHOUT a foreign key
--    (data-integrity audit 2026-12-03): DPDP erasure in backend.js
--    deliberately relinks a patient's rows to a one-way hash id
--    (hashId) so the clinical/financial skeleton survives with no
--    link back to the person. An FK to patients(id) would reject
--    every erasure push (HTTP 400) and the server copy would never
--    be erased. Referential integrity for patientId is enforced by
--    the app data layer instead; indexes on "patientId" remain.
-- 3. Dates the app stores as 'YYYY-MM-DD' keys are \`date\` columns;
--    full timestamps are timestamptz; nested app objects (teeth chart,
--    plan items, bill entries, Rx items, risk flags) are jsonb.
-- 4. RLS is ON for every table from the first minute. No table is left
--    open "to fix later". See the RLS section for the activation order:
--    anon (public) can ONLY insert a booking; staff need Supabase Auth;
--    patients get access only through a signed JWT claim (Phase B3).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Helpers
-- ---------------------------------------------------------------------

-- Server-side updated_at maintenance (client records have no updatedAt).
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. patients  (backend.js: findOrCreatePatient / createPatientDeduped)
--    fields: name, mobile, age (string!), gender, allergies,
--    medicalNotes, address, familyId, abha, teeth {}, riskFlags {},
--    source ('booking'|'admin'), intakeReview (portal flag), erasedAt
-- ---------------------------------------------------------------------
create table public.patients (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "erasedAt"     timestamptz,
  "name"         text not null default '',
  "mobile"       text not null default '',
  "age"          text not null default '',
  "gender"       text not null default '',
  "allergies"    text not null default '',
  "medicalNotes" text not null default '',
  "address"      text not null default '',
  "familyId"     text not null default '',
  -- Family account (2026-12-02): one mobile holds several patients;
  -- familyMobile = the shared household mobile, relation = the
  -- member's relation to the primary ('self'|'spouse'|'child'|
  -- 'parent'|'other'). Legacy rows: familyMobile '' → own mobile.
  "familyMobile" text not null default '',
  "relation"     text not null default 'self',
  "abha"         text not null default '',
  "teeth"        jsonb not null default '{}'::jsonb,
  "riskFlags"    jsonb not null default '{}'::jsonb,
  "source"       text not null default 'booking',
  "intakeReview" boolean not null default false
);
create index patients_mobile_idx on public.patients ("mobile") where "deletedAt" is null;
create trigger patients_updated before update on public.patients
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 2. appointments  (backend.js: createAppointment; bookings.js shapes)
--    fields: status, treatment, treatmentSlug, date, slot, chair,
--    name, mobile, age, durationMins, patientId, source,
--    portalRequest, portalRequestAt, notes
-- ---------------------------------------------------------------------
create table public.appointments (
  "id"               text primary key,
  "createdAt"        timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  "deletedAt"        timestamptz,
  "status"           text not null default 'Pending',
  "treatment"        text not null default '',
  "treatmentSlug"    text not null default '',
  "date"             date not null,
  "slot"             text not null,
  "chair"            smallint not null default 1 check ("chair" in (1, 2)),
  "name"             text not null default '',
  "mobile"           text not null default '',
  "age"              text not null default '',
  "durationMins"     integer not null default 30 check ("durationMins" > 0),
  "patientId"        text,
  "source"           text not null default '',
  "portalRequest"    text not null default '',
  "portalRequestAt"  timestamptz,
  "notes"            text not null default ''
);
create index appointments_date_chair_idx on public.appointments ("date", "chair") where "deletedAt" is null;
create index appointments_patient_idx on public.appointments ("patientId");
create index appointments_mobile_idx on public.appointments ("mobile");
create trigger appointments_updated before update on public.appointments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. treatment_plans  (PatientsTab addPlan)
--    fields: patientId, title, items [{tooth,treatment,estimate}],
--    totalEstimate, status ('proposed'|'accepted'|'in_progress'|'done'),
--    notes (cleared on erasure)
-- ---------------------------------------------------------------------
create table public.treatment_plans (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "patientId"     text not null,
  "title"         text not null default '',
  "items"         jsonb not null default '[]'::jsonb,
  "totalEstimate" numeric not null default 0,
  "status"        text not null default 'proposed',
  "notes"         text not null default ''
);
create index treatment_plans_patient_idx on public.treatment_plans ("patientId");
create index treatment_plans_status_idx on public.treatment_plans ("status", "createdAt");
create trigger treatment_plans_updated before update on public.treatment_plans
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. treatments_done  (PatientsTab addVisit)
--    fields: patientId, date, treatment, tooth, notes
-- ---------------------------------------------------------------------
create table public.treatments_done (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "patientId"  text not null,
  "date"       date not null,
  "treatment"  text not null default '',
  "tooth"      text not null default '',
  "notes"      text not null default ''
);
create index treatments_done_patient_idx on public.treatments_done ("patientId", "date");
create trigger treatments_done_updated before update on public.treatments_done
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. payments  (BillingTab addBill) — one row = one bill
--    fields: patientId, date, desc, total,
--    entries [{date, amount, mode, voidedAt?, voidReason?}], invoiceNo
-- ---------------------------------------------------------------------
create table public.payments (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "patientId"  text not null,
  "date"       date not null,
  "desc"       text not null default '',
  "total"      numeric not null default 0 check ("total" >= 0),
  "entries"    jsonb not null default '[]'::jsonb,
  "invoiceNo"  text not null default '',
  -- UPI pay-link tracking (2026-12-02): when the WhatsApp pay link
  -- was queued for this bill (null = never sent)
  "payLinkSentAt" timestamptz
);
create index payments_patient_idx on public.payments ("patientId");
create unique index payments_invoice_idx on public.payments ("invoiceNo") where "invoiceNo" <> '';
create trigger payments_updated before update on public.payments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 6. lab_cases  (LabTab addCase)
--    fields: patientId, work, shade, labName, tooth, sentDate,
--    expectedDate, receivedDate, fittedDate, cost, status, notes
--    (date fields are '' in the app until set → nullable date columns;
--     NOTE: app sends '' for unset dates — the sync layer converts ''
--     to null for date columns, see backend.js toServerRecord)
-- ---------------------------------------------------------------------
create table public.lab_cases (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "patientId"    text not null,
  "work"         text not null default '',
  "shade"        text not null default '',
  "labName"      text not null default '',
  "tooth"        text not null default '',
  "sentDate"     date,
  "expectedDate" date,
  "receivedDate" date,
  "fittedDate"   date,
  "cost"         numeric not null default 0,
  "status"       text not null default 'sent',
  "notes"        text not null default ''
);
create index lab_cases_patient_idx on public.lab_cases ("patientId");
create index lab_cases_status_idx on public.lab_cases ("status");
create trigger lab_cases_updated before update on public.lab_cases
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 7. expenses  (MoneyTab addExpense; consultant payouts are expenses
--    with a category — there is no separate payouts entity in the app)
--    fields: date, category, payee, amount, note
-- ---------------------------------------------------------------------
create table public.expenses (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      date not null,
  "category"  text not null default '',
  "payee"     text not null default '',
  "amount"    numeric not null default 0 check ("amount" >= 0),
  "note"      text not null default ''
);
create index expenses_date_idx on public.expenses ("date");
create trigger expenses_updated before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 8. prescriptions  (PatientsTab addRx)
--    fields: patientId, date, items [{medicine,dose,days,instructions}],
--    notes, safetyWarnings [{type,medicine,detail}] (Rx safety check,
--    Round 3), overrideReason (doctor override text, Round 3)
-- ---------------------------------------------------------------------
create table public.prescriptions (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "date"      date not null,
  "items"     jsonb not null default '[]'::jsonb,
  "notes"     text not null default '',
  -- Rx safety check (Round 3, reconciled 2026-12-02): warnings the
  -- checker raised at save time + the doctor's override reason.
  "safetyWarnings" jsonb not null default '[]'::jsonb,
  "overrideReason" text not null default ''
);
create index prescriptions_patient_idx on public.prescriptions ("patientId", "date");
create trigger prescriptions_updated before update on public.prescriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 9. xrays  (PatientsTab onXrayFile)
--    fields: patientId, date, label, mime, dataUrl, note
--    PHASE B: "dataUrl" (base64, ≤1.5 MB app cap) moves to a Supabase
--    Storage bucket; "storagePath" is reserved for that move and stays
--    null until then. Do NOT store large images in Postgres long-term.
-- ---------------------------------------------------------------------
create table public.xrays (
  "id"          text primary key,
  "createdAt"   timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  "deletedAt"   timestamptz,
  "patientId"   text not null,
  "date"        date not null,
  "label"       text not null default '',
  "mime"        text not null default '',
  "dataUrl"     text not null default '',
  "storagePath" text,
  "note"        text not null default ''
);
create index xrays_patient_idx on public.xrays ("patientId");
create trigger xrays_updated before update on public.xrays
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 10. consent_forms  (PatientsTab recordConsent + Portal data_storage)
--     fields: patientId, type ('procedure'|'data_storage'), planId,
--     treatment, agreedAt, source ('clinic'|'portal')
-- ---------------------------------------------------------------------
create table public.consent_forms (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "type"      text not null default '',
  "planId"    text not null default '',
  "treatment" text not null default '',
  "agreedAt"  timestamptz,
  "source"    text not null default ''
);
create index consent_forms_patient_idx on public.consent_forms ("patientId");
create trigger consent_forms_updated before update on public.consent_forms
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 11. audit_log  (backend.js audit()) — append-only by policy design
--     fields: ts, actor, action, entity, entityId, detail
--     NOTE: app rows carry "ts", not "createdAt" (written directly).
-- ---------------------------------------------------------------------
create table public.audit_log (
  "id"       text primary key,
  "ts"       timestamptz not null default now(),
  "actor"    text not null default '',
  "action"   text not null default '',
  "entity"   text not null default '',
  "entityId" text not null default '',
  "detail"   text not null default ''
);
create index audit_log_ts_idx on public.audit_log ("ts" desc);
create index audit_log_entity_idx on public.audit_log ("entity", "entityId");

-- ---------------------------------------------------------------------
-- 12. message_queue  (automation.js queueMessage)
--     fields: patientId, mobile, template, lang, body, apptId,
--     status ('PENDING_META'|'QUEUED'|'SENT_MANUAL'|'CANCELLED'), dueAt
-- ---------------------------------------------------------------------
create table public.message_queue (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null default '',
  "mobile"    text not null default '',
  "template"  text not null default '',
  "lang"      text not null default 'en',
  "body"      text not null default '',
  "apptId"    text not null default '',
  -- refId: extra dedupe key (e.g. waitlist entry id for slot offers)
  "refId"     text not null default '',
  "status"    text not null default 'PENDING_META',
  "dueAt"     timestamptz
);
create index message_queue_due_idx on public.message_queue ("status", "dueAt") where "deletedAt" is null;
create index message_queue_appt_idx on public.message_queue ("apptId", "template");
create trigger message_queue_updated before update on public.message_queue
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 13. waitlist  (AutomationTab addWaitlist)
--     fields: name, mobile, treatment, preferredDate, status
--     ('waiting'|'offered'|'booked'|'expired'; legacy 'notified'),
--     patientId (optional in app), offer fields (2026-12-02 auto-fill:
--     offeredAt, offerExpiresAt, offerApptId)
-- ---------------------------------------------------------------------
create table public.waitlist (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "name"          text not null default '',
  "mobile"        text not null default '',
  "treatment"     text not null default '',
  "preferredDate" date,
  "status"        text not null default 'waiting',
  "patientId"     text not null default '',
  "offeredAt"     timestamptz,
  "offerExpiresAt" timestamptz,
  "offerApptId"   text not null default ''
);
create index waitlist_status_idx on public.waitlist ("status", "preferredDate") where "deletedAt" is null;
create trigger waitlist_updated before update on public.waitlist
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 14. missed_calls  (AutomationTab addMissedCall)
--     fields: mobile, at, status ('logged'),
--     patientId (2026-12-02: linked when the number matches a patient)
-- ---------------------------------------------------------------------
create table public.missed_calls (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "mobile"    text not null default '',
  "at"        timestamptz,
  "status"    text not null default 'logged',
  "patientId" text not null default ''
);
create index missed_calls_mobile_idx on public.missed_calls ("mobile");
create trigger missed_calls_updated before update on public.missed_calls
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 15. intake_forms  (Portal submitIntake)
--     fields: patientId, date, medical, allergy, meds, riskFlags {},
--     source ('portal')
-- ---------------------------------------------------------------------
create table public.intake_forms (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "date"      date not null,
  "medical"   text not null default '',
  "allergy"   text not null default '',
  "meds"      text not null default '',
  "riskFlags" jsonb not null default '{}'::jsonb,
  "source"    text not null default 'portal'
);
create index intake_forms_patient_idx on public.intake_forms ("patientId");
create trigger intake_forms_updated before update on public.intake_forms
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 16. staff  (Admin.jsx Settings — DEMO PIN accounts, on-device today)
--     fields: name, role ('admin'|'doctor'|'reception'), pin
--     WARNING: demo PINs are stored in plain text in the app today.
--     At backend launch this table is only a migration bridge — real
--     staff login moves to Supabase Auth + public.profiles (below),
--     then this table is dropped. Never expose "pin" through the API:
--     RLS below grants it to NO client role.
-- ---------------------------------------------------------------------
create table public.staff (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "role"      text not null default 'reception',
  "pin"       text not null default ''
);
create trigger staff_updated before update on public.staff
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17. inventory  (InventoryTab addItem)
--     fields: name, qty, reorderLevel, expiry ('' until set → nullable)
-- ---------------------------------------------------------------------
create table public.inventory (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "name"         text not null default '',
  "qty"          numeric not null default 0,
  "reorderLevel" numeric not null default 0,
  "expiry"       date
);
create index inventory_name_idx on public.inventory ("name");
create trigger inventory_updated before update on public.inventory
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17b. sterilization_log  (SterilizationTab, 2026-12-02 — NABH-style
--      CSSD register: every autoclave cycle written down)
--      fields: date, time, instrumentSet, method, pouchCount,
--      staffName, result ('pass'|'fail'), notes
-- ---------------------------------------------------------------------
create table public.sterilization_log (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "date"          date not null,
  "time"          text not null default '',
  "instrumentSet" text not null default '',
  "method"        text not null default 'autoclave',
  "pouchCount"    integer not null default 0,
  "staffName"     text not null default '',
  "result"        text not null default 'pass',
  "notes"         text not null default ''
);
create index sterilization_log_date_idx on public.sterilization_log ("date") where "deletedAt" is null;
create trigger sterilization_log_updated before update on public.sterilization_log
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17c. gbp_checks  (GbpTab, 2026-12-02 — Google Business Profile
--      checklist state; one row per checklist item, id 'GBP-<key>')
--      fields: itemKey, done, doneAt
-- ---------------------------------------------------------------------
create table public.gbp_checks (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "itemKey"   text not null default '',
  "done"      boolean not null default false,
  "doneAt"    timestamptz
);
create trigger gbp_checks_updated before update on public.gbp_checks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17d. licences  (LicencesTab, 2026-12-02 — renewal tracker)
--      fields: name, number, issuedOn, expiresOn, note
-- ---------------------------------------------------------------------
create table public.licences (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "number"    text not null default '',
  "issuedOn"  date,
  "expiresOn" date,
  "note"      text not null default ''
);
create index licences_expiry_idx on public.licences ("expiresOn") where "deletedAt" is null;
create trigger licences_updated before update on public.licences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17e. packages  (PatientsTab/Portal, 2026-12-02 — prepaid sessions)
--      fields: patientId, name, totalSessions, price, paid,
--      expiresOn, usage [{date}]
-- ---------------------------------------------------------------------
create table public.packages (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "patientId"     text not null,
  "name"          text not null default '',
  "totalSessions" integer not null default 0,
  "price"         numeric not null default 0,
  "paid"          numeric not null default 0,
  "expiresOn"     date,
  "usage"         jsonb not null default '[]'::jsonb
);
create index packages_patient_idx on public.packages ("patientId");
create trigger packages_updated before update on public.packages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17f. bot_conversations  (BotTab simulator, 2026-12-02 — assistant
--      conversation log; real WhatsApp chats join here at Meta launch)
--      fields: messages [{from,text,intent?,handoff?,at}], handoff, source
-- ---------------------------------------------------------------------
create table public.bot_conversations (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "messages"  jsonb not null default '[]'::jsonb,
  "handoff"   boolean not null default false,
  "source"    text not null default 'simulator'
);
create trigger bot_conversations_updated before update on public.bot_conversations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17g. symptom_guides  (Round 3, 2026-12-02 — doctor-approved fixed
--      general-information answers for the website/portal guide.
--      PUBLIC CONTENT, no patient data: anon may read enabled rows.
--      fields: key, qEn, qHi, aEn, aHi, redFlag, enabled
-- ---------------------------------------------------------------------
create table public.symptom_guides (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "key"       text not null default '',
  "qEn"       text not null default '',
  "qHi"       text not null default '',
  "aEn"       text not null default '',
  "aHi"       text not null default '',
  "redFlag"   boolean not null default false,
  "enabled"   boolean not null default true
);
create index symptom_guides_key_idx on public.symptom_guides ("key") where "deletedAt" is null;
create trigger symptom_guides_updated before update on public.symptom_guides
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17h. broadcasts  (Round 3, 2026-12-02 — opt-in WhatsApp broadcast
--      records; per-patient messages live in message_queue)
--      fields: templateKey, bodyEn, bodyHi, vars(jsonb), recipientCount, status
-- ---------------------------------------------------------------------
create table public.broadcasts (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "templateKey" text not null default '',
  "bodyEn"    text not null default '',
  "bodyHi"    text not null default '',
  "vars"      jsonb not null default '{}'::jsonb,
  "recipientCount" integer not null default 0,
  "status"    text not null default 'PENDING_META'
);
create trigger broadcasts_updated before update on public.broadcasts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17i. social_posts  (Round 3, 2026-12-02 — 30-day content plan)
--      fields: date, type, hook, captionEn, captionHi, status
-- ---------------------------------------------------------------------
create table public.social_posts (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "type"      text not null default '',
  "hook"      text not null default '',
  "captionEn" text not null default '',
  "captionHi" text not null default '',
  "status"    text not null default 'planned'
);
create index social_posts_date_idx on public.social_posts ("date") where "deletedAt" is null;
create trigger social_posts_updated before update on public.social_posts
  for each row execute function public.set_updated_at();

-- Round 3 columns on existing tables (referral + broadcast opt-in):
alter table public.patients     add column if not exists "referralSource" text not null default '';
alter table public.patients     add column if not exists "optInWhatsApp"  boolean not null default false;
alter table public.patients     add column if not exists "optInAt"        timestamptz;
alter table public.patients     add column if not exists "optOutAt"       timestamptz;
alter table public.patients     add column if not exists "optOutNote"     text not null default '';
alter table public.appointments add column if not exists "referralSource" text not null default '';
alter table public.appointments add column if not exists "referralName"   text not null default '';

-- Gap-round columns (were only in supabase-schema-catchup.sql until
-- 2026-12-03 — kept here so this canonical file is complete;
-- idempotent, safe to re-run on a live project):
alter table public.patients add column if not exists "schemes"      jsonb not null default '[]'::jsonb;
alter table public.expenses add column if not exists "photoDataUrl" text not null default '';
alter table public.xrays    add column if not exists "tooth"        text not null default '';
alter table public.xrays    add column if not exists "xrayType"     text not null default 'other';

-- ---------------------------------------------------------------------
-- 17j. bmw_log  (Round 3 — biomedical waste daily record, BMW Rules
--      2016; annual Form IV by 30 June, records 5 years)
--      fields: date, category, weightKg, handoverAgency, receiptNo
-- ---------------------------------------------------------------------
create table public.bmw_log (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "category"  text not null default 'yellow',
  "weightKg"  numeric not null default 0,
  "handoverAgency" text not null default '',
  "receiptNo" text not null default ''
);
create index bmw_log_date_idx on public.bmw_log ("date") where "deletedAt" is null;
create trigger bmw_log_updated before update on public.bmw_log
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17k. equipment + equipment_faults  (Round 3 — AMC dates + faults)
-- ---------------------------------------------------------------------
create table public.equipment (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "amcExpiry" date
);
create trigger equipment_updated before update on public.equipment
  for each row execute function public.set_updated_at();

create table public.equipment_faults (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "equipmentId" text not null default '',
  "issue"     text not null default '',
  "status"    text not null default 'open',
  "reportedAt" timestamptz,
  "fixedAt"   timestamptz,
  "cost"      numeric not null default 0
);
create trigger equipment_faults_updated before update on public.equipment_faults
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17l. daily_checklist  (Round 3 — one row per date; items jsonb:
--      {morning:{key:{by,at}}, evening:{...}})
-- ---------------------------------------------------------------------
create table public.daily_checklist (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "items"     jsonb not null default '{}'::jsonb
);
create index daily_checklist_date_idx on public.daily_checklist ("date") where "deletedAt" is null;
create trigger daily_checklist_updated before update on public.daily_checklist
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 17m. attendance + roster  (Round 3 — staff attendance record and
--      doctor/consultant weekly roster)
-- ---------------------------------------------------------------------
create table public.attendance (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "staffId"   text not null default '',
  "date"      text not null default '',
  "status"    text not null default 'present'
);
create index attendance_staff_date_idx on public.attendance ("staffId", "date") where "deletedAt" is null;
create trigger attendance_updated before update on public.attendance
  for each row execute function public.set_updated_at();

create table public.roster (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "role"      text not null default 'doctor',
  "weekdays"  jsonb not null default '[]'::jsonb,
  "treatments" jsonb not null default '[]'::jsonb,
  "note"      text not null default ''
);
create trigger roster_updated before update on public.roster
  for each row execute function public.set_updated_at();

-- Round 3 columns: salary config on staff, bill→appointment link.
alter table public.staff    add column if not exists "monthlySalary"  numeric not null default 0;
alter table public.staff    add column if not exists "leaveDeduction" numeric not null default 0;
alter table public.payments add column if not exists "appointmentId"  text not null default '';
alter table public.appointments add column if not exists "arrivedAt"  timestamptz;
alter table public.appointments add column if not exists "arrivedVia" text;
alter table public.patients add column if not exists "dob"          text;
alter table public.patients add column if not exists "anniversary"  text;

-- 17n. care_cards (Round 3 — doctor-approved after-care cards; patient
--      portal reads them, staff edits. General info only.)
create table if not exists public.care_cards (
  id             text primary key,
  "treatmentSlug" text not null default '',
  "textEn"       text not null default '',
  "textHi"       text not null default '',
  "createdAt"    timestamptz not null default now(),
  "deletedAt"    timestamptz,
  updated_at     timestamptz not null default now()
);
create trigger care_cards_updated before update on public.care_cards
  for each row execute function public.set_updated_at();

-- 17o. perio_charts (Round 3 — gum chart per visit; patient-owned)
create table if not exists public.perio_charts (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  teeth       jsonb not null default '{}'::jsonb,
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);
create trigger perio_charts_updated before update on public.perio_charts
  for each row execute function public.set_updated_at();

-- 17o2. tooth_charts (FDI odontogram per charting session; patient-owned;
-- entries = { tooth: {condition, procedure, status, surfaces, note} })
create table if not exists public.tooth_charts (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  entries     jsonb not null default '{}'::jsonb,
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);
create trigger tooth_charts_updated before update on public.tooth_charts
  for each row execute function public.set_updated_at();

-- 17p. patient_photos (Round 3 — clinical photo timeline; image data
--      URL on-device today, storage bucket at Phase B; consent flag
--      is clinical_only — never marketing)
create table if not exists public.patient_photos (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  "dataUrl"   text not null default '',
  mime        text not null default '',
  label       text not null default '',
  consent     text not null default 'clinical_only',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);
create trigger patient_photos_updated before update on public.patient_photos
  for each row execute function public.set_updated_at();

-- 17q. lab_messages (Round 3 — per-case lab communication thread)
create table if not exists public.lab_messages (
  id          text primary key,
  "labCaseId" text not null default '',
  text        text not null default '',
  "dataUrl"   text not null default '',
  author      text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);
create trigger lab_messages_updated before update on public.lab_messages
  for each row execute function public.set_updated_at();

-- 17r. rx_interactions (Round 3 — doctor-editable interaction pairs
--      for the prescription safety check; alert only)
create table if not exists public.rx_interactions (
  id          text primary key,
  a           text not null default '',
  b           text not null default '',
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);
create trigger rx_interactions_updated before update on public.rx_interactions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 18. profiles — Supabase Auth staff roles (Phase B1 activation)
--     One row per auth.users account. Role lives HERE (server-side),
--     never in user-editable metadata. Policies read it through the
--     security-definer helper staff_role() below.
-- ---------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'doctor', 'reception')),
  name       text not null default '',
  created_at timestamptz not null default now()
);

-- Role of the currently signed-in staff user (null when signed out or
-- when the account has no profile row — deny by default).
create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

-- Patient id claim for the portal (Phase B3): an Edge Function verifies
-- the real OTP, then mints a JWT whose app_metadata carries patient_id.
-- Until that exists this returns null and every patient policy denies.
create or replace function public.jwt_patient_id()
returns text
language sql
stable
as $$
  select nullif((select auth.jwt()) -> 'app_metadata' ->> 'patient_id', '');
$$;

-- ---------------------------------------------------------------------
-- 19. site_settings — site.jsx stores (settings / treatment overrides /
--     blog overrides) move here at launch so admin changes apply to
--     every visitor, not only the admin's browser. Key/value jsonb.
--     Keys: 'settings', 'treatment_overrides', 'blog_overrides'.
--     NOT wired in code yet — table ready, wiring is a Phase B step.
-- ---------------------------------------------------------------------
create table public.site_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================
-- Activation order (honest, staged — see BACKEND_LAUNCH_RUNBOOK.md):
--   STAGE 0 (schema day): everything below is live immediately.
--     * anon (public website, publishable key): can INSERT one booking
--       into appointments and NOTHING else. No reads of any patient
--       data, ever. This closes the IDOR class (patient A reading
--       patient B) at the database, not in app code.
--     * authenticated staff: full clinical access per role (below).
--       Until staff actually sign in via Supabase Auth, staff writes
--       from the app keep working LOCALLY and background sync of staff
--       entities will be refused by RLS (403) and parked in the app's
--       sync outbox — visible, retryable, never silently lost. Do NOT
--       "fix" that by opening anon writes on clinical tables.
--   STAGE 1 (staff Auth wired): create auth users + profiles rows;
--     the same policies now serve real staff sessions.
--   STAGE 2 (portal real OTP): Edge Function mints patient JWTs;
--     jwt_patient_id() policies below start matching. Until then the
--     portal stays in demo-OTP local mode and these policies deny all.
--
-- Grants first (official Supabase guidance: new tables on existing
-- projects arrive with broad default grants — revoke, then grant back
-- only what each role needs), then one policy per operation.
-- =====================================================================

-- ---- grants: revoke everything, grant back the minimum ----
revoke all on all tables in schema public from anon, authenticated;

-- anon: booking insert only (+ nothing else anywhere)
grant insert on public.appointments to anon;

-- authenticated staff: clinical tables (policies still gate every row)
grant select, insert, update on public.patients        to authenticated;
grant select, insert, update on public.appointments    to authenticated;
grant select, insert, update on public.treatment_plans to authenticated;
grant select, insert, update on public.treatments_done to authenticated;
grant select, insert, update on public.payments        to authenticated;
grant select, insert, update on public.lab_cases       to authenticated;
grant select, insert, update on public.expenses        to authenticated;
grant select, insert, update on public.prescriptions   to authenticated;
grant select, insert, update on public.xrays           to authenticated;
grant select, insert, update on public.consent_forms   to authenticated;
grant select, insert, update on public.message_queue   to authenticated;
grant select, insert, update on public.waitlist        to authenticated;
grant select, insert, update on public.missed_calls    to authenticated;
grant select, insert, update on public.intake_forms    to authenticated;
grant select, insert, update, delete on public.inventory to authenticated;
grant select, insert, update on public.sterilization_log to authenticated;
grant select, insert, update on public.gbp_checks        to authenticated;
grant select, insert, update on public.licences          to authenticated;
grant select, insert, update on public.packages          to authenticated;
grant select, insert, update on public.bot_conversations to authenticated;
grant select on public.symptom_guides to anon;
grant select, insert, update on public.symptom_guides to authenticated;
grant select, insert, update on public.broadcasts    to authenticated;
grant select, insert, update on public.social_posts  to authenticated;
grant select, insert, update on public.bmw_log       to authenticated;
grant select, insert, update on public.equipment     to authenticated;
grant select, insert, update on public.equipment_faults to authenticated;
grant select, insert, update on public.daily_checklist to authenticated;
grant select, insert, update on public.attendance    to authenticated;
grant select, insert, update on public.roster        to authenticated;
grant select, insert, update on public.care_cards    to authenticated;
grant select, insert, update on public.perio_charts   to authenticated;
grant select, insert, update on public.tooth_charts   to authenticated;
grant select, insert, update on public.patient_photos to authenticated;
grant select, insert, update on public.lab_messages   to authenticated;
grant select, insert, update on public.rx_interactions to authenticated;
grant select, insert on public.audit_log               to authenticated;
grant select on public.profiles                        to authenticated;
grant select, insert, update on public.site_settings  to authenticated;
-- staff (demo PIN table): NO client grants at all — service_role only.
-- Hard DELETE is granted nowhere else: the app soft-deletes.

-- ---- enable RLS everywhere ----
alter table public.patients        enable row level security;
alter table public.appointments    enable row level security;
alter table public.treatment_plans enable row level security;
alter table public.treatments_done enable row level security;
alter table public.payments        enable row level security;
alter table public.lab_cases       enable row level security;
alter table public.expenses        enable row level security;
alter table public.prescriptions   enable row level security;
alter table public.xrays           enable row level security;
alter table public.consent_forms   enable row level security;
alter table public.audit_log       enable row level security;
alter table public.message_queue   enable row level security;
alter table public.waitlist        enable row level security;
alter table public.missed_calls    enable row level security;
alter table public.intake_forms    enable row level security;
alter table public.staff           enable row level security;
alter table public.inventory       enable row level security;
alter table public.sterilization_log enable row level security;
alter table public.gbp_checks      enable row level security;
alter table public.licences        enable row level security;
alter table public.packages        enable row level security;
alter table public.bot_conversations enable row level security;
alter table public.symptom_guides   enable row level security;
alter table public.broadcasts      enable row level security;
alter table public.social_posts    enable row level security;
alter table public.bmw_log         enable row level security;
alter table public.equipment       enable row level security;
alter table public.equipment_faults enable row level security;
alter table public.daily_checklist enable row level security;
alter table public.attendance      enable row level security;
alter table public.roster          enable row level security;
alter table public.care_cards      enable row level security;
alter table public.perio_charts    enable row level security;
alter table public.tooth_charts    enable row level security;
alter table public.patient_photos  enable row level security;
alter table public.lab_messages    enable row level security;
alter table public.rx_interactions enable row level security;
alter table public.profiles        enable row level security;
alter table public.site_settings   enable row level security;

-- ---- helper predicates (wrapped in select for initPlan caching) ----
-- staff: signed in AND has a profiles row with a known role.
-- NOTE: policies below call (select public.staff_role()) so Postgres
-- evaluates it once per statement (official RLS performance pattern).

-- ============================ ANON ============================
-- Public booking: insert-only, and the row must look like a fresh
-- public booking (valid Indian mobile, Pending, not deleted, no
-- patient link forged by the client — staff/app links it later).
-- NOTE: the client sends these with Prefer: resolution=ignore-duplicates
-- (plain INSERT … ON CONFLICT DO NOTHING) because merge-duplicates
-- would need UPDATE privilege, which anon must never have.
create policy anon_insert_booking on public.appointments
  for insert to anon
  with check (
    "status" = 'Pending'
    and "deletedAt" is null
    and "mobile" ~ '^[6-9][0-9]{9}$'
    and "patientId" is null
    and "portalRequest" = ''
  );
-- No anon SELECT/UPDATE/DELETE policy anywhere: with RLS on and no
-- matching policy, anon reads return zero rows. Patient data is never
-- readable with the publishable key alone.

-- ============================ STAFF ============================
-- profiles: a staff user can read only their own profile row.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

-- Clinical tables: any recognised staff role can read/write, EXCEPT
-- expenses (admin only — mirrors backend.js ADMIN_ONLY_ENTITIES) and
-- audit_log reads (admin/doctor only). Role refusals for erasure /
-- export / payment-void stay enforced in the app data layer + audit
-- today; column-level RLS for those is a documented Phase B hardening
-- item (see runbook "known limits").

-- patients
create policy staff_patients_select on public.patients for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_patients_insert on public.patients for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_patients_update on public.patients for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- appointments
create policy staff_appointments_select on public.appointments for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_appointments_insert on public.appointments for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_appointments_update on public.appointments for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- treatment_plans
create policy staff_plans_select on public.treatment_plans for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_plans_insert on public.treatment_plans for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_plans_update on public.treatment_plans for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- treatments_done
create policy staff_done_select on public.treatments_done for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_done_insert on public.treatments_done for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_done_update on public.treatments_done for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- payments (void-entry guard stays app-layer + audit for now)
create policy staff_payments_select on public.payments for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_payments_insert on public.payments for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_payments_update on public.payments for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- lab_cases
create policy staff_lab_select on public.lab_cases for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_lab_insert on public.lab_cases for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_lab_update on public.lab_cases for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- expenses: ADMIN ONLY (mirrors backend.js ADMIN_ONLY_ENTITIES)
create policy admin_expenses_select on public.expenses for select to authenticated
  using ((select public.staff_role()) = 'admin');
create policy admin_expenses_insert on public.expenses for insert to authenticated
  with check ((select public.staff_role()) = 'admin');
create policy admin_expenses_update on public.expenses for update to authenticated
  using ((select public.staff_role()) = 'admin')
  with check ((select public.staff_role()) = 'admin');

-- prescriptions
create policy staff_rx_select on public.prescriptions for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_rx_insert on public.prescriptions for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_rx_update on public.prescriptions for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- xrays
create policy staff_xrays_select on public.xrays for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_xrays_insert on public.xrays for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_xrays_update on public.xrays for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- consent_forms
create policy staff_consent_select on public.consent_forms for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_consent_insert on public.consent_forms for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_consent_update on public.consent_forms for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- message_queue
create policy staff_msgq_select on public.message_queue for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_msgq_insert on public.message_queue for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_msgq_update on public.message_queue for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- waitlist
create policy staff_waitlist_select on public.waitlist for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_waitlist_insert on public.waitlist for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_waitlist_update on public.waitlist for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- missed_calls
create policy staff_missed_select on public.missed_calls for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_missed_insert on public.missed_calls for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_missed_update on public.missed_calls for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- intake_forms
create policy staff_intake_select on public.intake_forms for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_intake_insert on public.intake_forms for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_intake_update on public.intake_forms for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- inventory (the one entity the app hard-deletes via remove())
create policy staff_inventory_select on public.inventory for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_inventory_insert on public.inventory for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_inventory_update on public.inventory for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_inventory_delete on public.inventory for delete to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- sterilization_log: all staff (daily CSSD register)
create policy staff_ster_select on public.sterilization_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_ster_insert on public.sterilization_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_ster_update on public.sterilization_log for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- gbp_checks: admin + doctor (matches Admin UI role gating)
create policy staff_gbp_select on public.gbp_checks for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));
create policy staff_gbp_insert on public.gbp_checks for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor'));
create policy staff_gbp_update on public.gbp_checks for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'))
  with check ((select public.staff_role()) in ('admin', 'doctor'));

-- licences: admin + doctor (matches Admin UI role gating)
create policy staff_lic_select on public.licences for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));
create policy staff_lic_insert on public.licences for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor'));
create policy staff_lic_update on public.licences for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'))
  with check ((select public.staff_role()) in ('admin', 'doctor'));

-- packages: staff manage; patient portal reads own rows (Phase B3 policy below)
create policy staff_pkg_select on public.packages for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_pkg_insert on public.packages for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_pkg_update on public.packages for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- bot_conversations: all staff (simulator + future WhatsApp log)
create policy staff_bot_select on public.bot_conversations for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_bot_insert on public.bot_conversations for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_bot_update on public.bot_conversations for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- symptom_guides: PUBLIC information content (doctor-approved fixed
-- answers, no patient data). Anon may read ENABLED, non-deleted rows
-- so the public website can render the guide at backend phase; this
-- is the one deliberate anon-SELECT exception. Writes are staff-only.
create policy anon_guides_select on public.symptom_guides for select to anon
  using ("enabled" = true and "deletedAt" is null);
create policy staff_guides_select on public.symptom_guides for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_guides_insert on public.symptom_guides for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_guides_update on public.symptom_guides for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- broadcasts + social_posts: staff-only operational content, no
-- patient rows (recipient mobiles live only in message_queue).
create policy staff_broadcasts_select on public.broadcasts for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_broadcasts_insert on public.broadcasts for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_broadcasts_update on public.broadcasts for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_social_select on public.social_posts for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_social_insert on public.social_posts for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_social_update on public.social_posts for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- operations tables (bmw_log, equipment, equipment_faults,
-- daily_checklist, attendance, roster): staff-only operational data.
create policy staff_bmw_select on public.bmw_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_bmw_insert on public.bmw_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_bmw_update on public.bmw_log for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eq_select on public.equipment for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eq_insert on public.equipment for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eq_update on public.equipment for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eqf_select on public.equipment_faults for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eqf_insert on public.equipment_faults for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_eqf_update on public.equipment_faults for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_chk_select on public.daily_checklist for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_chk_insert on public.daily_checklist for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_chk_update on public.daily_checklist for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_att_select on public.attendance for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_att_insert on public.attendance for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_att_update on public.attendance for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_ros_select on public.roster for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_ros_insert on public.roster for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_ros_update on public.roster for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_cc_select on public.care_cards for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_cc_insert on public.care_cards for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_cc_update on public.care_cards for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_cc_select on public.care_cards for select to authenticated
  using ((select public.jwt_patient_id()) is not null);
-- perio_charts + patient_photos: staff full, patient reads OWN rows only
create policy staff_perio_all on public.perio_charts for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_perio_select on public.perio_charts for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
-- tooth_charts: staff full, patient reads OWN rows only (same as perio)
create policy staff_toothchart_all on public.tooth_charts for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_toothchart_select on public.tooth_charts for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy staff_photos_all on public.patient_photos for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_photos_select on public.patient_photos for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
-- lab_messages + rx_interactions: staff only (no patient access)
create policy staff_labmsg_all on public.lab_messages for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_rxint_all on public.rx_interactions for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- audit_log: staff may APPEND; only admin/doctor may read; nobody may
-- update or delete through the API (append-only trail).
create policy staff_audit_insert on public.audit_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_audit_select on public.audit_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));

-- site_settings: staff write, staff read. (Public read of settings is
-- added ONLY when the site actually reads settings server-side —
-- Phase B wiring step; until then no public read is needed.)
create policy staff_settings_select on public.site_settings for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_settings_insert on public.site_settings for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_settings_update on public.site_settings for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

-- staff (demo PIN table): RLS on, ZERO policies, ZERO grants →
-- reachable only by service_role (server-side). Intentional.

-- ============================ PATIENT PORTAL ============================
-- Phase B3 (real OTP → Edge Function mints JWT with
-- app_metadata.patient_id). A patient can touch ONLY rows whose
-- "patientId" equals their claim. Patient A can never read patient B:
-- the check is the JWT claim, not anything the client sends in the
-- query. Until the Edge Function exists, jwt_patient_id() is null and
-- every policy below matches zero rows (deny by default).
-- NOTE: these policies are for role \`authenticated\` because a patient
-- JWT is an authenticated session. Staff policies above also target
-- \`authenticated\` but require a profiles role, which patients don't
-- have — the two sets cannot cross-match.

-- own profile row (read-only)
create policy patient_patients_select on public.patients for select to authenticated
  using ("id" = (select public.jwt_patient_id()));

-- own appointments: read + portal request updates
-- (column-level restriction to portalRequest* is app-layer today;
--  DB trigger hardening is a documented Phase B item — see runbook)
create policy patient_appointments_select on public.appointments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_appointments_update on public.appointments for update to authenticated
  using ("patientId" = (select public.jwt_patient_id()))
  with check ("patientId" = (select public.jwt_patient_id()));

-- own clinical reads
create policy patient_plans_select on public.treatment_plans for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_done_select on public.treatments_done for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_payments_select on public.payments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_packages_select on public.packages for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_rx_select on public.prescriptions for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_xrays_select on public.xrays for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

-- own intake + consent: read own, insert own
create policy patient_intake_select on public.intake_forms for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_intake_insert on public.intake_forms for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));
create policy patient_consent_select on public.consent_forms for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_consent_insert on public.consent_forms for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));

-- =====================================================================
-- SECURITY NOTES (BugHunter lens — hunt-idor / hunt-auth-bypass)
-- =====================================================================
-- * IDOR: every patient-scoped read compares "patientId" to the JWT
--   claim (jwt_patient_id()), never to a client-supplied parameter.
--   Swapping an id in the URL/query returns zero rows.
-- * Auth bypass: role comes from public.profiles (server-written),
--   read via security-definer staff_role(). It is NOT read from
--   user_metadata (user-editable) — official docs warn against that.
-- * The publishable key is public by design; with the grants+policies
--   above it can do exactly one thing: insert a Pending booking.
--   Booking spam is bounded by app-side validation today; add a
--   rate-limit (Edge Function / Turnstile) at Phase B if abused.
-- * service_role / secret key bypasses RLS completely. It must NEVER
--   appear in the website bundle or this repo. Server-side only.
-- * staff.pin: no client grant exists; the column is unreachable via
--   PostgREST for anon/authenticated. Still: replace PIN login with
--   Supabase Auth at launch and DROP public.staff afterwards.
-- * Erasure (DPDP): the app anonymises rows; on the server the same
--   updates flow through staff UPDATE policies. Hard-delete of the
--   erased skeleton, if the lawyer requires it, is a service_role
--   maintenance job — deliberately not grantable to any client role.
-- * Test after running: Supabase docs recommend pgTAP RLS tests
--   (\`supabase test db\`). Minimum manual checks are in the runbook
--   verify checklist (anon read = 0 rows, anon insert bad mobile =
--   rejected, reception cannot read expenses).
-- =====================================================================

-- =====================================================================
-- FEATURE-TOGGLES + GAP FEATURES (2026-12-02 night round)
-- New entities: membership_plans, memberships, instalments,
-- aligner_cases, aligner_checkins, teleconsults, education_items.
-- Plus: patients."schemes" (Ayushman/ESI/CGHS tags — info only,
-- never an empanelment claim), xrays."tooth"/"xrayType" (organizer
-- auto-tags), expenses."photoDataUrl" (bill photo).
-- Multi-branch was SKIPPED by founder order — no branches table.
-- SQL remains UNVERIFIED (no Postgres on the build VM) — run the
-- runbook verify checklist on the real project before trusting it.
-- =====================================================================

alter table public.patients add column "schemes" jsonb not null default '[]'::jsonb;
alter table public.xrays    add column "tooth"    text not null default '';
alter table public.xrays    add column "xrayType" text not null default 'other';
alter table public.expenses add column "photoDataUrl" text not null default '';

-- membership_plans: doctor-set plans (price 0 = not yet set; the
-- public site shows a plan only when price > 0).
create table public.membership_plans (
  "id"             text primary key,
  "createdAt"      timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  "deletedAt"      timestamptz,
  "name"           text not null default '',
  "price"          numeric not null default 0 check ("price" >= 0),
  "validityMonths" integer not null default 12 check ("validityMonths" > 0),
  "benefits"       jsonb not null default '[]'::jsonb
);
create trigger membership_plans_updated before update on public.membership_plans
  for each row execute function public.set_updated_at();

-- memberships: patient enrolments. usage = [{benefit, date}],
-- payments = [{amount, date, method}] (gaps.js shapes).
create table public.memberships (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "patientId"    text not null,
  "planId"       text not null references public.membership_plans ("id"),
  "startDate"    date not null,
  "endDate"      date not null,
  "price"        numeric not null default 0 check ("price" >= 0),
  "paid"         numeric not null default 0 check ("paid" >= 0),
  "usage"        jsonb not null default '[]'::jsonb,
  "payments"     jsonb not null default '[]'::jsonb,
  "cancelledAt"  timestamptz,
  "note"         text not null default ''
);
create index memberships_patient_idx on public.memberships ("patientId");
create trigger memberships_updated before update on public.memberships
  for each row execute function public.set_updated_at();

-- instalments: clinic's own EMI split of a bill (not NBFC).
-- parts = jsonb [{seq, amount, dueDate, paidAt, paidAmount, method}].
create table public.instalments (
  "id"          text primary key,
  "createdAt"   timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  "deletedAt"   timestamptz,
  "patientId"   text not null,
  "billId"      text not null default '',
  "total"       numeric not null default 0 check ("total" >= 0),
  "parts"       jsonb not null default '[]'::jsonb,
  "cancelledAt" timestamptz,
  "note"        text not null default ''
);
create index instalments_patient_idx on public.instalments ("patientId");
create trigger instalments_updated before update on public.instalments
  for each row execute function public.set_updated_at();

-- aligner_cases: tray schedule. aligner_checkins: patient photos
-- (clinical_only consent; dataUrl redacted in exports, destroyed on
-- erasure — see backend.js erasePatient).
create table public.aligner_cases (
  "id"             text primary key,
  "createdAt"      timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  "deletedAt"      timestamptz,
  "patientId"      text not null,
  "totalTrays"     integer not null default 1 check ("totalTrays" > 0),
  "currentTray"    integer not null default 1,
  "daysPerTray"    integer not null default 14 check ("daysPerTray" > 0),
  "startDate"      date not null,
  "nextChangeDate" date,
  "status"         text not null default 'active',
  "note"           text not null default ''
);
create index aligner_cases_patient_idx on public.aligner_cases ("patientId");
create trigger aligner_cases_updated before update on public.aligner_cases
  for each row execute function public.set_updated_at();

create table public.aligner_checkins (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "caseId"     text not null references public.aligner_cases ("id"),
  "patientId"  text not null,
  "date"       date not null,
  "tray"       integer not null default 1,
  "dataUrl"    text not null default '',
  "consent"    text not null default 'clinical_only',
  "note"       text not null default '',
  "doctorNote" text not null default ''
);
create index aligner_checkins_case_idx on public.aligner_checkins ("caseId");
create trigger aligner_checkins_updated before update on public.aligner_checkins
  for each row execute function public.set_updated_at();

-- teleconsults: request → doctor approves → Jitsi link queued.
-- Feature default OFF until doctor/lawyer haan.
create table public.teleconsults (
  "id"              text primary key,
  "createdAt"       timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  "deletedAt"       timestamptz,
  "patientId"       text not null,
  "reason"          text not null default '',
  "preferredDate"   date,
  "preferredTime"   text not null default '',
  "status"          text not null default 'requested',
  "consentAt"       timestamptz,
  "identityChecked" boolean not null default false,
  "videoLink"       text not null default '',
  "notes"           text not null default '',
  "approvedAt"      timestamptz,
  "doneAt"          timestamptz
);
create index teleconsults_patient_idx on public.teleconsults ("patientId");
create trigger teleconsults_updated before update on public.teleconsults
  for each row execute function public.set_updated_at();

-- education_items: patient education library (EN + HI, optional
-- video URL — doctor supplies real links only).
create table public.education_items (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "title"     text not null default '',
  "titleHi"   text not null default '',
  "body"      text not null default '',
  "bodyHi"    text not null default '',
  "videoUrl"  text not null default '',
  "published" boolean not null default true
);
create trigger education_items_updated before update on public.education_items
  for each row execute function public.set_updated_at();

-- RLS: deny-by-default; staff full access; patients read (and, for
-- check-ins/requests, insert) ONLY their own rows via JWT claim.
alter table public.membership_plans enable row level security;
alter table public.memberships      enable row level security;
alter table public.instalments      enable row level security;
alter table public.aligner_cases    enable row level security;
alter table public.aligner_checkins enable row level security;
alter table public.teleconsults     enable row level security;
alter table public.education_items  enable row level security;

grant select, insert, update on public.membership_plans to authenticated;
grant select, insert, update on public.memberships      to authenticated;
grant select, insert, update on public.instalments      to authenticated;
grant select, insert, update on public.aligner_cases    to authenticated;
grant select, insert, update on public.aligner_checkins to authenticated;
grant select, insert, update on public.teleconsults     to authenticated;
grant select, insert, update on public.education_items  to authenticated;

create policy staff_mplans_all on public.membership_plans for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy staff_mships_all on public.memberships for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_mships_select on public.memberships for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy staff_inst_all on public.instalments for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_inst_select on public.instalments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy staff_alc_all on public.aligner_cases for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_alc_select on public.aligner_cases for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy staff_alk_all on public.aligner_checkins for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_alk_select on public.aligner_checkins for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_alk_insert on public.aligner_checkins for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));
create policy staff_tc_all on public.teleconsults for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_tc_select on public.teleconsults for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));
create policy patient_tc_insert on public.teleconsults for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));
create policy staff_edu_all on public.education_items for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));
create policy patient_edu_select on public.education_items for select to authenticated
  using ((select public.jwt_patient_id()) is not null and "published" = true);

-- ---------------------------------------------------------------------
-- FORCE RLS (security audit 2026-12-03): ENABLE alone lets the table
-- owner bypass policies. FORCE closes that too — PostgREST roles
-- (anon/authenticated) are unaffected, service_role still bypasses
-- by design for dashboard/maintenance work.
alter table public.aligner_cases force row level security;
alter table public.aligner_checkins force row level security;
alter table public.appointments force row level security;
alter table public.attendance force row level security;
alter table public.audit_log force row level security;
alter table public.bmw_log force row level security;
alter table public.bot_conversations force row level security;
alter table public.broadcasts force row level security;
alter table public.care_cards force row level security;
alter table public.consent_forms force row level security;
alter table public.daily_checklist force row level security;
alter table public.education_items force row level security;
alter table public.equipment force row level security;
alter table public.equipment_faults force row level security;
alter table public.expenses force row level security;
alter table public.gbp_checks force row level security;
alter table public.instalments force row level security;
alter table public.intake_forms force row level security;
alter table public.inventory force row level security;
alter table public.lab_cases force row level security;
alter table public.lab_messages force row level security;
alter table public.licences force row level security;
alter table public.membership_plans force row level security;
alter table public.memberships force row level security;
alter table public.message_queue force row level security;
alter table public.missed_calls force row level security;
alter table public.packages force row level security;
alter table public.patient_photos force row level security;
alter table public.patients force row level security;
alter table public.payments force row level security;
alter table public.perio_charts force row level security;
alter table public.tooth_charts force row level security;
alter table public.prescriptions force row level security;
alter table public.profiles force row level security;
alter table public.roster force row level security;
alter table public.rx_interactions force row level security;
alter table public.site_settings force row level security;
alter table public.social_posts force row level security;
alter table public.staff force row level security;
alter table public.sterilization_log force row level security;
alter table public.symptom_guides force row level security;
alter table public.teleconsults force row level security;
alter table public.treatment_plans force row level security;
alter table public.treatments_done force row level security;
alter table public.waitlist force row level security;
alter table public.xrays force row level security;

-- Tell PostgREST to reload its schema cache so the new tables are
-- visible to the Data API immediately (belt-and-braces: Supabase
-- also watches DDL, but a stale cache after a big paste is a known
-- cause of "table not found" right after setup). Added 2026-12-03.
notify pgrst, 'reload schema';
`,N=`-- =====================================================================
-- Shivaaye — CATCH-UP schema v2 (TRUE migration, idempotent).
-- Generated 2026-12-03 by 06_WORKFLOW/generate-catchup.py — do not
-- hand-edit; regenerate whenever supabase-schema.sql changes.
--
-- HOW TO USE: Supabase Dashboard → SQL Editor → paste whole file → Run.
-- Safe on a project that already has an older schema version AND on a
-- fresh project. Existing tables/data are untouched.
--
-- WHY v2 (2026-12-03): v1 only added IF NOT EXISTS guards. Live run
-- failed with ERROR 42703: column "ts" does not exist — audit_log
-- existed from an old schema without "ts", CREATE TABLE IF NOT EXISTS
-- was skipped, then the index on "ts" aborted the whole transaction.
-- v2 fixes the ORDER: every table is created, then EVERY column is
-- added with ADD COLUMN IF NOT EXISTS, and only then do indexes,
-- triggers and policies run — so nothing references a column that
-- the migration has not already guaranteed.
--
-- Source of truth: supabase-schema.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Helper function (needed by triggers; references no tables)
-- ---------------------------------------------------------------------
-- =====================================================================
-- Shivaaye Dental Hospital — Clinic OS — Supabase schema + RLS
-- File: 06_WORKFLOW/supabase-schema.sql
-- Prepared: 2026-12-02 (backend prep round)
-- Reconciled: 2026-12-02 (fix round) — full field diff of every
-- create/update call site vs these tables; added prescriptions
-- "safetyWarnings"/"overrideReason"; backend.js DATE_FIELDS now
-- covers every nullable date/timestamptz column (optInAt, optOutAt,
-- arrivedAt, amcExpiry, reportedAt, fixedAt). SQL still UNVERIFIED
-- (no Postgres on the build VM) — run the runbook verify checklist
-- on the real project before trusting it.
--
-- HOW TO USE (launch day): Supabase Dashboard → SQL Editor → paste this
-- whole file → Run. It is safe to run once on a fresh project.
-- DO NOT run it on a project that already has these tables with data.
--
-- DESIGN DECISIONS (read before changing anything):
-- 1. Column names are QUOTED camelCase ("patientId", "createdAt", ...)
--    because they match the app's record shapes in
--    site/src/lib/backend.js EXACTLY. The existing background-sync code
--    (supabasePush) sends the raw record JSON to PostgREST, so columns
--    must carry the same names or fields would silently drop. A future
--    snake_case refactor would need a mapping layer in backend.js —
--    deliberately NOT done now, so launch stays "paste 2 keys".
-- 2. Every entity table has: "id" text PK (app-generated ids like
--    'BK-XXXX-YYYY'), "createdAt" timestamptz, "deletedAt" timestamptz
--    (soft delete — medical records are never hard-deleted), plus a
--    server-managed updated_at + trigger (client never sends it).
-- 2b. "patientId" columns are plain text WITHOUT a foreign key
--    (data-integrity audit 2026-12-03): DPDP erasure in backend.js
--    deliberately relinks a patient's rows to a one-way hash id
--    (hashId) so the clinical/financial skeleton survives with no
--    link back to the person. An FK to patients(id) would reject
--    every erasure push (HTTP 400) and the server copy would never
--    be erased. Referential integrity for patientId is enforced by
--    the app data layer instead; indexes on "patientId" remain.
-- 3. Dates the app stores as 'YYYY-MM-DD' keys are \`date\` columns;
--    full timestamps are timestamptz; nested app objects (teeth chart,
--    plan items, bill entries, Rx items, risk flags) are jsonb.
-- 4. RLS is ON for every table from the first minute. No table is left
--    open "to fix later". See the RLS section for the activation order:
--    anon (public) can ONLY insert a booking; staff need Supabase Auth;
--    patients get access only through a signed JWT claim (Phase B3).
-- =====================================================================
-- ---------------------------------------------------------------------
-- 0. Helpers
-- ---------------------------------------------------------------------
-- Server-side updated_at maintenance (client records have no updatedAt).
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Tables (create only what is missing)
-- ---------------------------------------------------------------------
-- ---------------------------------------------------------------------
-- 1. patients  (backend.js: findOrCreatePatient / createPatientDeduped)
--    fields: name, mobile, age (string!), gender, allergies,
--    medicalNotes, address, familyId, abha, teeth {}, riskFlags {},
--    source ('booking'|'admin'), intakeReview (portal flag), erasedAt
-- ---------------------------------------------------------------------
create table if not exists public.patients (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "erasedAt"     timestamptz,
  "name"         text not null default '',
  "mobile"       text not null default '',
  "age"          text not null default '',
  "gender"       text not null default '',
  "allergies"    text not null default '',
  "medicalNotes" text not null default '',
  "address"      text not null default '',
  "familyId"     text not null default '',
  -- Family account (2026-12-02): one mobile holds several patients;
  -- familyMobile = the shared household mobile, relation = the
  -- member's relation to the primary ('self'|'spouse'|'child'|
  -- 'parent'|'other'). Legacy rows: familyMobile '' → own mobile.
  "familyMobile" text not null default '',
  "relation"     text not null default 'self',
  "abha"         text not null default '',
  "teeth"        jsonb not null default '{}'::jsonb,
  "riskFlags"    jsonb not null default '{}'::jsonb,
  "source"       text not null default 'booking',
  "intakeReview" boolean not null default false
);

-- ---------------------------------------------------------------------
-- 2. appointments  (backend.js: createAppointment; bookings.js shapes)
--    fields: status, treatment, treatmentSlug, date, slot, chair,
--    name, mobile, age, durationMins, patientId, source,
--    portalRequest, portalRequestAt, notes
-- ---------------------------------------------------------------------
create table if not exists public.appointments (
  "id"               text primary key,
  "createdAt"        timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  "deletedAt"        timestamptz,
  "status"           text not null default 'Pending',
  "treatment"        text not null default '',
  "treatmentSlug"    text not null default '',
  "date"             date not null,
  "slot"             text not null,
  "chair"            smallint not null default 1 check ("chair" in (1, 2)),
  "name"             text not null default '',
  "mobile"           text not null default '',
  "age"              text not null default '',
  "durationMins"     integer not null default 30 check ("durationMins" > 0),
  "patientId"        text,
  "source"           text not null default '',
  "portalRequest"    text not null default '',
  "portalRequestAt"  timestamptz,
  "notes"            text not null default ''
);

-- ---------------------------------------------------------------------
-- 3. treatment_plans  (PatientsTab addPlan)
--    fields: patientId, title, items [{tooth,treatment,estimate}],
--    totalEstimate, status ('proposed'|'accepted'|'in_progress'|'done'),
--    notes (cleared on erasure)
-- ---------------------------------------------------------------------
create table if not exists public.treatment_plans (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "patientId"     text not null,
  "title"         text not null default '',
  "items"         jsonb not null default '[]'::jsonb,
  "totalEstimate" numeric not null default 0,
  "status"        text not null default 'proposed',
  "notes"         text not null default ''
);

-- ---------------------------------------------------------------------
-- 4. treatments_done  (PatientsTab addVisit)
--    fields: patientId, date, treatment, tooth, notes
-- ---------------------------------------------------------------------
create table if not exists public.treatments_done (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "patientId"  text not null,
  "date"       date not null,
  "treatment"  text not null default '',
  "tooth"      text not null default '',
  "notes"      text not null default ''
);

-- ---------------------------------------------------------------------
-- 5. payments  (BillingTab addBill) — one row = one bill
--    fields: patientId, date, desc, total,
--    entries [{date, amount, mode, voidedAt?, voidReason?}], invoiceNo
-- ---------------------------------------------------------------------
create table if not exists public.payments (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "patientId"  text not null,
  "date"       date not null,
  "desc"       text not null default '',
  "total"      numeric not null default 0 check ("total" >= 0),
  "entries"    jsonb not null default '[]'::jsonb,
  "invoiceNo"  text not null default '',
  -- UPI pay-link tracking (2026-12-02): when the WhatsApp pay link
  -- was queued for this bill (null = never sent)
  "payLinkSentAt" timestamptz
);

-- ---------------------------------------------------------------------
-- 6. lab_cases  (LabTab addCase)
--    fields: patientId, work, shade, labName, tooth, sentDate,
--    expectedDate, receivedDate, fittedDate, cost, status, notes
--    (date fields are '' in the app until set → nullable date columns;
--     NOTE: app sends '' for unset dates — the sync layer converts ''
--     to null for date columns, see backend.js toServerRecord)
-- ---------------------------------------------------------------------
create table if not exists public.lab_cases (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "patientId"    text not null,
  "work"         text not null default '',
  "shade"        text not null default '',
  "labName"      text not null default '',
  "tooth"        text not null default '',
  "sentDate"     date,
  "expectedDate" date,
  "receivedDate" date,
  "fittedDate"   date,
  "cost"         numeric not null default 0,
  "status"       text not null default 'sent',
  "notes"        text not null default ''
);

-- ---------------------------------------------------------------------
-- 7. expenses  (MoneyTab addExpense; consultant payouts are expenses
--    with a category — there is no separate payouts entity in the app)
--    fields: date, category, payee, amount, note
-- ---------------------------------------------------------------------
create table if not exists public.expenses (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      date not null,
  "category"  text not null default '',
  "payee"     text not null default '',
  "amount"    numeric not null default 0 check ("amount" >= 0),
  "note"      text not null default ''
);

-- ---------------------------------------------------------------------
-- 8. prescriptions  (PatientsTab addRx)
--    fields: patientId, date, items [{medicine,dose,days,instructions}],
--    notes, safetyWarnings [{type,medicine,detail}] (Rx safety check,
--    Round 3), overrideReason (doctor override text, Round 3)
-- ---------------------------------------------------------------------
create table if not exists public.prescriptions (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "date"      date not null,
  "items"     jsonb not null default '[]'::jsonb,
  "notes"     text not null default '',
  -- Rx safety check (Round 3, reconciled 2026-12-02): warnings the
  -- checker raised at save time + the doctor's override reason.
  "safetyWarnings" jsonb not null default '[]'::jsonb,
  "overrideReason" text not null default ''
);

-- ---------------------------------------------------------------------
-- 9. xrays  (PatientsTab onXrayFile)
--    fields: patientId, date, label, mime, dataUrl, note
--    PHASE B: "dataUrl" (base64, ≤1.5 MB app cap) moves to a Supabase
--    Storage bucket; "storagePath" is reserved for that move and stays
--    null until then. Do NOT store large images in Postgres long-term.
-- ---------------------------------------------------------------------
create table if not exists public.xrays (
  "id"          text primary key,
  "createdAt"   timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  "deletedAt"   timestamptz,
  "patientId"   text not null,
  "date"        date not null,
  "label"       text not null default '',
  "mime"        text not null default '',
  "dataUrl"     text not null default '',
  "storagePath" text,
  "note"        text not null default ''
);

-- ---------------------------------------------------------------------
-- 10. consent_forms  (PatientsTab recordConsent + Portal data_storage)
--     fields: patientId, type ('procedure'|'data_storage'), planId,
--     treatment, agreedAt, source ('clinic'|'portal')
-- ---------------------------------------------------------------------
create table if not exists public.consent_forms (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "type"      text not null default '',
  "planId"    text not null default '',
  "treatment" text not null default '',
  "agreedAt"  timestamptz,
  "source"    text not null default ''
);

-- ---------------------------------------------------------------------
-- 11. audit_log  (backend.js audit()) — append-only by policy design
--     fields: ts, actor, action, entity, entityId, detail
--     NOTE: app rows carry "ts", not "createdAt" (written directly).
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  "id"       text primary key,
  "ts"       timestamptz not null default now(),
  "actor"    text not null default '',
  "action"   text not null default '',
  "entity"   text not null default '',
  "entityId" text not null default '',
  "detail"   text not null default ''
);

-- ---------------------------------------------------------------------
-- 12. message_queue  (automation.js queueMessage)
--     fields: patientId, mobile, template, lang, body, apptId,
--     status ('PENDING_META'|'QUEUED'|'SENT_MANUAL'|'CANCELLED'), dueAt
-- ---------------------------------------------------------------------
create table if not exists public.message_queue (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null default '',
  "mobile"    text not null default '',
  "template"  text not null default '',
  "lang"      text not null default 'en',
  "body"      text not null default '',
  "apptId"    text not null default '',
  -- refId: extra dedupe key (e.g. waitlist entry id for slot offers)
  "refId"     text not null default '',
  "status"    text not null default 'PENDING_META',
  "dueAt"     timestamptz
);

-- ---------------------------------------------------------------------
-- 13. waitlist  (AutomationTab addWaitlist)
--     fields: name, mobile, treatment, preferredDate, status
--     ('waiting'|'offered'|'booked'|'expired'; legacy 'notified'),
--     patientId (optional in app), offer fields (2026-12-02 auto-fill:
--     offeredAt, offerExpiresAt, offerApptId)
-- ---------------------------------------------------------------------
create table if not exists public.waitlist (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "name"          text not null default '',
  "mobile"        text not null default '',
  "treatment"     text not null default '',
  "preferredDate" date,
  "status"        text not null default 'waiting',
  "patientId"     text not null default '',
  "offeredAt"     timestamptz,
  "offerExpiresAt" timestamptz,
  "offerApptId"   text not null default ''
);

-- ---------------------------------------------------------------------
-- 14. missed_calls  (AutomationTab addMissedCall)
--     fields: mobile, at, status ('logged'),
--     patientId (2026-12-02: linked when the number matches a patient)
-- ---------------------------------------------------------------------
create table if not exists public.missed_calls (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "mobile"    text not null default '',
  "at"        timestamptz,
  "status"    text not null default 'logged',
  "patientId" text not null default ''
);

-- ---------------------------------------------------------------------
-- 15. intake_forms  (Portal submitIntake)
--     fields: patientId, date, medical, allergy, meds, riskFlags {},
--     source ('portal')
-- ---------------------------------------------------------------------
create table if not exists public.intake_forms (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "patientId" text not null,
  "date"      date not null,
  "medical"   text not null default '',
  "allergy"   text not null default '',
  "meds"      text not null default '',
  "riskFlags" jsonb not null default '{}'::jsonb,
  "source"    text not null default 'portal'
);

-- ---------------------------------------------------------------------
-- 16. staff  (Admin.jsx Settings — DEMO PIN accounts, on-device today)
--     fields: name, role ('admin'|'doctor'|'reception'), pin
--     WARNING: demo PINs are stored in plain text in the app today.
--     At backend launch this table is only a migration bridge — real
--     staff login moves to Supabase Auth + public.profiles (below),
--     then this table is dropped. Never expose "pin" through the API:
--     RLS below grants it to NO client role.
-- ---------------------------------------------------------------------
create table if not exists public.staff (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "role"      text not null default 'reception',
  "pin"       text not null default ''
);

-- ---------------------------------------------------------------------
-- 17. inventory  (InventoryTab addItem)
--     fields: name, qty, reorderLevel, expiry ('' until set → nullable)
-- ---------------------------------------------------------------------
create table if not exists public.inventory (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "name"         text not null default '',
  "qty"          numeric not null default 0,
  "reorderLevel" numeric not null default 0,
  "expiry"       date
);

-- ---------------------------------------------------------------------
-- 17b. sterilization_log  (SterilizationTab, 2026-12-02 — NABH-style
--      CSSD register: every autoclave cycle written down)
--      fields: date, time, instrumentSet, method, pouchCount,
--      staffName, result ('pass'|'fail'), notes
-- ---------------------------------------------------------------------
create table if not exists public.sterilization_log (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "date"          date not null,
  "time"          text not null default '',
  "instrumentSet" text not null default '',
  "method"        text not null default 'autoclave',
  "pouchCount"    integer not null default 0,
  "staffName"     text not null default '',
  "result"        text not null default 'pass',
  "notes"         text not null default ''
);

-- ---------------------------------------------------------------------
-- 17c. gbp_checks  (GbpTab, 2026-12-02 — Google Business Profile
--      checklist state; one row per checklist item, id 'GBP-<key>')
--      fields: itemKey, done, doneAt
-- ---------------------------------------------------------------------
create table if not exists public.gbp_checks (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "itemKey"   text not null default '',
  "done"      boolean not null default false,
  "doneAt"    timestamptz
);

-- ---------------------------------------------------------------------
-- 17d. licences  (LicencesTab, 2026-12-02 — renewal tracker)
--      fields: name, number, issuedOn, expiresOn, note
-- ---------------------------------------------------------------------
create table if not exists public.licences (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "number"    text not null default '',
  "issuedOn"  date,
  "expiresOn" date,
  "note"      text not null default ''
);

-- ---------------------------------------------------------------------
-- 17e. packages  (PatientsTab/Portal, 2026-12-02 — prepaid sessions)
--      fields: patientId, name, totalSessions, price, paid,
--      expiresOn, usage [{date}]
-- ---------------------------------------------------------------------
create table if not exists public.packages (
  "id"            text primary key,
  "createdAt"     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  "deletedAt"     timestamptz,
  "patientId"     text not null,
  "name"          text not null default '',
  "totalSessions" integer not null default 0,
  "price"         numeric not null default 0,
  "paid"          numeric not null default 0,
  "expiresOn"     date,
  "usage"         jsonb not null default '[]'::jsonb
);

-- ---------------------------------------------------------------------
-- 17f. bot_conversations  (BotTab simulator, 2026-12-02 — assistant
--      conversation log; real WhatsApp chats join here at Meta launch)
--      fields: messages [{from,text,intent?,handoff?,at}], handoff, source
-- ---------------------------------------------------------------------
create table if not exists public.bot_conversations (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "messages"  jsonb not null default '[]'::jsonb,
  "handoff"   boolean not null default false,
  "source"    text not null default 'simulator'
);

-- ---------------------------------------------------------------------
-- 17g. symptom_guides  (Round 3, 2026-12-02 — doctor-approved fixed
--      general-information answers for the website/portal guide.
--      PUBLIC CONTENT, no patient data: anon may read enabled rows.
--      fields: key, qEn, qHi, aEn, aHi, redFlag, enabled
-- ---------------------------------------------------------------------
create table if not exists public.symptom_guides (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "key"       text not null default '',
  "qEn"       text not null default '',
  "qHi"       text not null default '',
  "aEn"       text not null default '',
  "aHi"       text not null default '',
  "redFlag"   boolean not null default false,
  "enabled"   boolean not null default true
);

-- ---------------------------------------------------------------------
-- 17h. broadcasts  (Round 3, 2026-12-02 — opt-in WhatsApp broadcast
--      records; per-patient messages live in message_queue)
--      fields: templateKey, bodyEn, bodyHi, vars(jsonb), recipientCount, status
-- ---------------------------------------------------------------------
create table if not exists public.broadcasts (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "templateKey" text not null default '',
  "bodyEn"    text not null default '',
  "bodyHi"    text not null default '',
  "vars"      jsonb not null default '{}'::jsonb,
  "recipientCount" integer not null default 0,
  "status"    text not null default 'PENDING_META'
);

-- ---------------------------------------------------------------------
-- 17i. social_posts  (Round 3, 2026-12-02 — 30-day content plan)
--      fields: date, type, hook, captionEn, captionHi, status
-- ---------------------------------------------------------------------
create table if not exists public.social_posts (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "type"      text not null default '',
  "hook"      text not null default '',
  "captionEn" text not null default '',
  "captionHi" text not null default '',
  "status"    text not null default 'planned'
);

-- ---------------------------------------------------------------------
-- 17j. bmw_log  (Round 3 — biomedical waste daily record, BMW Rules
--      2016; annual Form IV by 30 June, records 5 years)
--      fields: date, category, weightKg, handoverAgency, receiptNo
-- ---------------------------------------------------------------------
create table if not exists public.bmw_log (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "category"  text not null default 'yellow',
  "weightKg"  numeric not null default 0,
  "handoverAgency" text not null default '',
  "receiptNo" text not null default ''
);

-- ---------------------------------------------------------------------
-- 17k. equipment + equipment_faults  (Round 3 — AMC dates + faults)
-- ---------------------------------------------------------------------
create table if not exists public.equipment (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "amcExpiry" date
);

create table if not exists public.equipment_faults (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "equipmentId" text not null default '',
  "issue"     text not null default '',
  "status"    text not null default 'open',
  "reportedAt" timestamptz,
  "fixedAt"   timestamptz,
  "cost"      numeric not null default 0
);

-- ---------------------------------------------------------------------
-- 17l. daily_checklist  (Round 3 — one row per date; items jsonb:
--      {morning:{key:{by,at}}, evening:{...}})
-- ---------------------------------------------------------------------
create table if not exists public.daily_checklist (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "date"      text not null default '',
  "items"     jsonb not null default '{}'::jsonb
);

-- ---------------------------------------------------------------------
-- 17m. attendance + roster  (Round 3 — staff attendance record and
--      doctor/consultant weekly roster)
-- ---------------------------------------------------------------------
create table if not exists public.attendance (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "staffId"   text not null default '',
  "date"      text not null default '',
  "status"    text not null default 'present'
);

create table if not exists public.roster (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "name"      text not null default '',
  "role"      text not null default 'doctor',
  "weekdays"  jsonb not null default '[]'::jsonb,
  "treatments" jsonb not null default '[]'::jsonb,
  "note"      text not null default ''
);

-- 17n. care_cards (Round 3 — doctor-approved after-care cards; patient
--      portal reads them, staff edits. General info only.)
create table if not exists public.care_cards (
  id             text primary key,
  "treatmentSlug" text not null default '',
  "textEn"       text not null default '',
  "textHi"       text not null default '',
  "createdAt"    timestamptz not null default now(),
  "deletedAt"    timestamptz,
  updated_at     timestamptz not null default now()
);

-- 17o. perio_charts (Round 3 — gum chart per visit; patient-owned)
create table if not exists public.perio_charts (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  teeth       jsonb not null default '{}'::jsonb,
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);

-- 17o2. tooth_charts (FDI odontogram per charting session; patient-owned;
-- entries = { tooth: {condition, procedure, status, surfaces, note} })
create table if not exists public.tooth_charts (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  entries     jsonb not null default '{}'::jsonb,
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);

-- 17p. patient_photos (Round 3 — clinical photo timeline; image data
--      URL on-device today, storage bucket at Phase B; consent flag
--      is clinical_only — never marketing)
create table if not exists public.patient_photos (
  id          text primary key,
  "patientId" text not null default '',
  date        text not null default '',
  "dataUrl"   text not null default '',
  mime        text not null default '',
  label       text not null default '',
  consent     text not null default 'clinical_only',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);

-- 17q. lab_messages (Round 3 — per-case lab communication thread)
create table if not exists public.lab_messages (
  id          text primary key,
  "labCaseId" text not null default '',
  text        text not null default '',
  "dataUrl"   text not null default '',
  author      text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);

-- 17r. rx_interactions (Round 3 — doctor-editable interaction pairs
--      for the prescription safety check; alert only)
create table if not exists public.rx_interactions (
  id          text primary key,
  a           text not null default '',
  b           text not null default '',
  note        text not null default '',
  "createdAt" timestamptz not null default now(),
  "deletedAt" timestamptz,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 18. profiles — Supabase Auth staff roles (Phase B1 activation)
--     One row per auth.users account. Role lives HERE (server-side),
--     never in user-editable metadata. Policies read it through the
--     security-definer helper staff_role() below.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'doctor', 'reception')),
  name       text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 19. site_settings — site.jsx stores (settings / treatment overrides /
--     blog overrides) move here at launch so admin changes apply to
--     every visitor, not only the admin's browser. Key/value jsonb.
--     Keys: 'settings', 'treatment_overrides', 'blog_overrides'.
--     NOT wired in code yet — table ready, wiring is a Phase B step.
-- ---------------------------------------------------------------------
create table if not exists public.site_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- membership_plans: doctor-set plans (price 0 = not yet set; the
-- public site shows a plan only when price > 0).
create table if not exists public.membership_plans (
  "id"             text primary key,
  "createdAt"      timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  "deletedAt"      timestamptz,
  "name"           text not null default '',
  "price"          numeric not null default 0 check ("price" >= 0),
  "validityMonths" integer not null default 12 check ("validityMonths" > 0),
  "benefits"       jsonb not null default '[]'::jsonb
);

-- memberships: patient enrolments. usage = [{benefit, date}],
-- payments = [{amount, date, method}] (gaps.js shapes).
create table if not exists public.memberships (
  "id"           text primary key,
  "createdAt"    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  "deletedAt"    timestamptz,
  "patientId"    text not null,
  "planId"       text not null references public.membership_plans ("id"),
  "startDate"    date not null,
  "endDate"      date not null,
  "price"        numeric not null default 0 check ("price" >= 0),
  "paid"         numeric not null default 0 check ("paid" >= 0),
  "usage"        jsonb not null default '[]'::jsonb,
  "payments"     jsonb not null default '[]'::jsonb,
  "cancelledAt"  timestamptz,
  "note"         text not null default ''
);

-- instalments: clinic's own EMI split of a bill (not NBFC).
-- parts = jsonb [{seq, amount, dueDate, paidAt, paidAmount, method}].
create table if not exists public.instalments (
  "id"          text primary key,
  "createdAt"   timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  "deletedAt"   timestamptz,
  "patientId"   text not null,
  "billId"      text not null default '',
  "total"       numeric not null default 0 check ("total" >= 0),
  "parts"       jsonb not null default '[]'::jsonb,
  "cancelledAt" timestamptz,
  "note"        text not null default ''
);

-- aligner_cases: tray schedule. aligner_checkins: patient photos
-- (clinical_only consent; dataUrl redacted in exports, destroyed on
-- erasure — see backend.js erasePatient).
create table if not exists public.aligner_cases (
  "id"             text primary key,
  "createdAt"      timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  "deletedAt"      timestamptz,
  "patientId"      text not null,
  "totalTrays"     integer not null default 1 check ("totalTrays" > 0),
  "currentTray"    integer not null default 1,
  "daysPerTray"    integer not null default 14 check ("daysPerTray" > 0),
  "startDate"      date not null,
  "nextChangeDate" date,
  "status"         text not null default 'active',
  "note"           text not null default ''
);

create table if not exists public.aligner_checkins (
  "id"         text primary key,
  "createdAt"  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  "deletedAt"  timestamptz,
  "caseId"     text not null references public.aligner_cases ("id"),
  "patientId"  text not null,
  "date"       date not null,
  "tray"       integer not null default 1,
  "dataUrl"    text not null default '',
  "consent"    text not null default 'clinical_only',
  "note"       text not null default '',
  "doctorNote" text not null default ''
);

-- teleconsults: request → doctor approves → Jitsi link queued.
-- Feature default OFF until doctor/lawyer haan.
create table if not exists public.teleconsults (
  "id"              text primary key,
  "createdAt"       timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  "deletedAt"       timestamptz,
  "patientId"       text not null,
  "reason"          text not null default '',
  "preferredDate"   date,
  "preferredTime"   text not null default '',
  "status"          text not null default 'requested',
  "consentAt"       timestamptz,
  "identityChecked" boolean not null default false,
  "videoLink"       text not null default '',
  "notes"           text not null default '',
  "approvedAt"      timestamptz,
  "doneAt"          timestamptz
);

-- education_items: patient education library (EN + HI, optional
-- video URL — doctor supplies real links only).
create table if not exists public.education_items (
  "id"        text primary key,
  "createdAt" timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  "deletedAt" timestamptz,
  "title"     text not null default '',
  "titleHi"   text not null default '',
  "body"      text not null default '',
  "bodyHi"    text not null default '',
  "videoUrl"  text not null default '',
  "published" boolean not null default true
);

-- ---------------------------------------------------------------------
-- 3. Columns (old tables gain every new column BEFORE any
--    index/trigger/policy below references them)
-- ---------------------------------------------------------------------
alter table public.patients add column if not exists "id" text;
alter table public.patients add column if not exists "createdAt" timestamptz not null default now();
alter table public.patients add column if not exists updated_at timestamptz not null default now();
alter table public.patients add column if not exists "deletedAt" timestamptz;
alter table public.patients add column if not exists "erasedAt" timestamptz;
alter table public.patients add column if not exists "name" text not null default '';
alter table public.patients add column if not exists "mobile" text not null default '';
alter table public.patients add column if not exists "age" text not null default '';
alter table public.patients add column if not exists "gender" text not null default '';
alter table public.patients add column if not exists "allergies" text not null default '';
alter table public.patients add column if not exists "medicalNotes" text not null default '';
alter table public.patients add column if not exists "address" text not null default '';
alter table public.patients add column if not exists "familyId" text not null default '';
alter table public.patients add column if not exists "familyMobile" text not null default '';
alter table public.patients add column if not exists "relation" text not null default 'self';
alter table public.patients add column if not exists "abha" text not null default '';
alter table public.patients add column if not exists "teeth" jsonb not null default '{}'::jsonb;
alter table public.patients add column if not exists "riskFlags" jsonb not null default '{}'::jsonb;
alter table public.patients add column if not exists "source" text not null default 'booking';
alter table public.patients add column if not exists "intakeReview" boolean not null default false;
alter table public.patients add column if not exists "referralSource" text not null default '';
alter table public.patients add column if not exists "optInWhatsApp" boolean not null default false;
alter table public.patients add column if not exists "optInAt" timestamptz;
alter table public.patients add column if not exists "optOutAt" timestamptz;
alter table public.patients add column if not exists "optOutNote" text not null default '';
alter table public.patients add column if not exists "schemes" jsonb not null default '[]'::jsonb;
alter table public.patients add column if not exists "dob" text;
alter table public.patients add column if not exists "anniversary" text;

alter table public.appointments add column if not exists "id" text;
alter table public.appointments add column if not exists "createdAt" timestamptz not null default now();
alter table public.appointments add column if not exists updated_at timestamptz not null default now();
alter table public.appointments add column if not exists "deletedAt" timestamptz;
alter table public.appointments add column if not exists "status" text not null default 'Pending';
alter table public.appointments add column if not exists "treatment" text not null default '';
alter table public.appointments add column if not exists "treatmentSlug" text not null default '';
alter table public.appointments add column if not exists "date" date;
alter table public.appointments add column if not exists "slot" text;
alter table public.appointments add column if not exists "chair" smallint not null default 1 check ("chair" in (1, 2));
alter table public.appointments add column if not exists "name" text not null default '';
alter table public.appointments add column if not exists "mobile" text not null default '';
alter table public.appointments add column if not exists "age" text not null default '';
alter table public.appointments add column if not exists "durationMins" integer not null default 30 check ("durationMins" > 0);
alter table public.appointments add column if not exists "patientId" text;
alter table public.appointments add column if not exists "source" text not null default '';
alter table public.appointments add column if not exists "portalRequest" text not null default '';
alter table public.appointments add column if not exists "portalRequestAt" timestamptz;
alter table public.appointments add column if not exists "notes" text not null default '';
alter table public.appointments add column if not exists "referralSource" text not null default '';
alter table public.appointments add column if not exists "referralName" text not null default '';
alter table public.appointments add column if not exists "arrivedAt" timestamptz;
alter table public.appointments add column if not exists "arrivedVia" text;

alter table public.treatment_plans add column if not exists "id" text;
alter table public.treatment_plans add column if not exists "createdAt" timestamptz not null default now();
alter table public.treatment_plans add column if not exists updated_at timestamptz not null default now();
alter table public.treatment_plans add column if not exists "deletedAt" timestamptz;
alter table public.treatment_plans add column if not exists "patientId" text;
alter table public.treatment_plans add column if not exists "title" text not null default '';
alter table public.treatment_plans add column if not exists "items" jsonb not null default '[]'::jsonb;
alter table public.treatment_plans add column if not exists "totalEstimate" numeric not null default 0;
alter table public.treatment_plans add column if not exists "status" text not null default 'proposed';
alter table public.treatment_plans add column if not exists "notes" text not null default '';

alter table public.treatments_done add column if not exists "id" text;
alter table public.treatments_done add column if not exists "createdAt" timestamptz not null default now();
alter table public.treatments_done add column if not exists updated_at timestamptz not null default now();
alter table public.treatments_done add column if not exists "deletedAt" timestamptz;
alter table public.treatments_done add column if not exists "patientId" text;
alter table public.treatments_done add column if not exists "date" date;
alter table public.treatments_done add column if not exists "treatment" text not null default '';
alter table public.treatments_done add column if not exists "tooth" text not null default '';
alter table public.treatments_done add column if not exists "notes" text not null default '';

alter table public.payments add column if not exists "id" text;
alter table public.payments add column if not exists "createdAt" timestamptz not null default now();
alter table public.payments add column if not exists updated_at timestamptz not null default now();
alter table public.payments add column if not exists "deletedAt" timestamptz;
alter table public.payments add column if not exists "patientId" text;
alter table public.payments add column if not exists "date" date;
alter table public.payments add column if not exists "desc" text not null default '';
alter table public.payments add column if not exists "total" numeric not null default 0 check ("total" >= 0);
alter table public.payments add column if not exists "entries" jsonb not null default '[]'::jsonb;
alter table public.payments add column if not exists "invoiceNo" text not null default '';
alter table public.payments add column if not exists "payLinkSentAt" timestamptz;
alter table public.payments add column if not exists "appointmentId" text not null default '';

alter table public.lab_cases add column if not exists "id" text;
alter table public.lab_cases add column if not exists "createdAt" timestamptz not null default now();
alter table public.lab_cases add column if not exists updated_at timestamptz not null default now();
alter table public.lab_cases add column if not exists "deletedAt" timestamptz;
alter table public.lab_cases add column if not exists "patientId" text;
alter table public.lab_cases add column if not exists "work" text not null default '';
alter table public.lab_cases add column if not exists "shade" text not null default '';
alter table public.lab_cases add column if not exists "labName" text not null default '';
alter table public.lab_cases add column if not exists "tooth" text not null default '';
alter table public.lab_cases add column if not exists "sentDate" date;
alter table public.lab_cases add column if not exists "expectedDate" date;
alter table public.lab_cases add column if not exists "receivedDate" date;
alter table public.lab_cases add column if not exists "fittedDate" date;
alter table public.lab_cases add column if not exists "cost" numeric not null default 0;
alter table public.lab_cases add column if not exists "status" text not null default 'sent';
alter table public.lab_cases add column if not exists "notes" text not null default '';

alter table public.expenses add column if not exists "id" text;
alter table public.expenses add column if not exists "createdAt" timestamptz not null default now();
alter table public.expenses add column if not exists updated_at timestamptz not null default now();
alter table public.expenses add column if not exists "deletedAt" timestamptz;
alter table public.expenses add column if not exists "date" date;
alter table public.expenses add column if not exists "category" text not null default '';
alter table public.expenses add column if not exists "payee" text not null default '';
alter table public.expenses add column if not exists "amount" numeric not null default 0 check ("amount" >= 0);
alter table public.expenses add column if not exists "note" text not null default '';
alter table public.expenses add column if not exists "photoDataUrl" text not null default '';

alter table public.prescriptions add column if not exists "id" text;
alter table public.prescriptions add column if not exists "createdAt" timestamptz not null default now();
alter table public.prescriptions add column if not exists updated_at timestamptz not null default now();
alter table public.prescriptions add column if not exists "deletedAt" timestamptz;
alter table public.prescriptions add column if not exists "patientId" text;
alter table public.prescriptions add column if not exists "date" date;
alter table public.prescriptions add column if not exists "items" jsonb not null default '[]'::jsonb;
alter table public.prescriptions add column if not exists "notes" text not null default '';
alter table public.prescriptions add column if not exists "safetyWarnings" jsonb not null default '[]'::jsonb;
alter table public.prescriptions add column if not exists "overrideReason" text not null default '';

alter table public.xrays add column if not exists "id" text;
alter table public.xrays add column if not exists "createdAt" timestamptz not null default now();
alter table public.xrays add column if not exists updated_at timestamptz not null default now();
alter table public.xrays add column if not exists "deletedAt" timestamptz;
alter table public.xrays add column if not exists "patientId" text;
alter table public.xrays add column if not exists "date" date;
alter table public.xrays add column if not exists "label" text not null default '';
alter table public.xrays add column if not exists "mime" text not null default '';
alter table public.xrays add column if not exists "dataUrl" text not null default '';
alter table public.xrays add column if not exists "storagePath" text;
alter table public.xrays add column if not exists "note" text not null default '';
alter table public.xrays add column if not exists "tooth" text not null default '';
alter table public.xrays add column if not exists "xrayType" text not null default 'other';

alter table public.consent_forms add column if not exists "id" text;
alter table public.consent_forms add column if not exists "createdAt" timestamptz not null default now();
alter table public.consent_forms add column if not exists updated_at timestamptz not null default now();
alter table public.consent_forms add column if not exists "deletedAt" timestamptz;
alter table public.consent_forms add column if not exists "patientId" text;
alter table public.consent_forms add column if not exists "type" text not null default '';
alter table public.consent_forms add column if not exists "planId" text not null default '';
alter table public.consent_forms add column if not exists "treatment" text not null default '';
alter table public.consent_forms add column if not exists "agreedAt" timestamptz;
alter table public.consent_forms add column if not exists "source" text not null default '';

alter table public.audit_log add column if not exists "id" text;
alter table public.audit_log add column if not exists "ts" timestamptz not null default now();
alter table public.audit_log add column if not exists "actor" text not null default '';
alter table public.audit_log add column if not exists "action" text not null default '';
alter table public.audit_log add column if not exists "entity" text not null default '';
alter table public.audit_log add column if not exists "entityId" text not null default '';
alter table public.audit_log add column if not exists "detail" text not null default '';

alter table public.message_queue add column if not exists "id" text;
alter table public.message_queue add column if not exists "createdAt" timestamptz not null default now();
alter table public.message_queue add column if not exists updated_at timestamptz not null default now();
alter table public.message_queue add column if not exists "deletedAt" timestamptz;
alter table public.message_queue add column if not exists "patientId" text not null default '';
alter table public.message_queue add column if not exists "mobile" text not null default '';
alter table public.message_queue add column if not exists "template" text not null default '';
alter table public.message_queue add column if not exists "lang" text not null default 'en';
alter table public.message_queue add column if not exists "body" text not null default '';
alter table public.message_queue add column if not exists "apptId" text not null default '';
alter table public.message_queue add column if not exists "refId" text not null default '';
alter table public.message_queue add column if not exists "status" text not null default 'PENDING_META';
alter table public.message_queue add column if not exists "dueAt" timestamptz;

alter table public.waitlist add column if not exists "id" text;
alter table public.waitlist add column if not exists "createdAt" timestamptz not null default now();
alter table public.waitlist add column if not exists updated_at timestamptz not null default now();
alter table public.waitlist add column if not exists "deletedAt" timestamptz;
alter table public.waitlist add column if not exists "name" text not null default '';
alter table public.waitlist add column if not exists "mobile" text not null default '';
alter table public.waitlist add column if not exists "treatment" text not null default '';
alter table public.waitlist add column if not exists "preferredDate" date;
alter table public.waitlist add column if not exists "status" text not null default 'waiting';
alter table public.waitlist add column if not exists "patientId" text not null default '';
alter table public.waitlist add column if not exists "offeredAt" timestamptz;
alter table public.waitlist add column if not exists "offerExpiresAt" timestamptz;
alter table public.waitlist add column if not exists "offerApptId" text not null default '';

alter table public.missed_calls add column if not exists "id" text;
alter table public.missed_calls add column if not exists "createdAt" timestamptz not null default now();
alter table public.missed_calls add column if not exists updated_at timestamptz not null default now();
alter table public.missed_calls add column if not exists "deletedAt" timestamptz;
alter table public.missed_calls add column if not exists "mobile" text not null default '';
alter table public.missed_calls add column if not exists "at" timestamptz;
alter table public.missed_calls add column if not exists "status" text not null default 'logged';
alter table public.missed_calls add column if not exists "patientId" text not null default '';

alter table public.intake_forms add column if not exists "id" text;
alter table public.intake_forms add column if not exists "createdAt" timestamptz not null default now();
alter table public.intake_forms add column if not exists updated_at timestamptz not null default now();
alter table public.intake_forms add column if not exists "deletedAt" timestamptz;
alter table public.intake_forms add column if not exists "patientId" text;
alter table public.intake_forms add column if not exists "date" date;
alter table public.intake_forms add column if not exists "medical" text not null default '';
alter table public.intake_forms add column if not exists "allergy" text not null default '';
alter table public.intake_forms add column if not exists "meds" text not null default '';
alter table public.intake_forms add column if not exists "riskFlags" jsonb not null default '{}'::jsonb;
alter table public.intake_forms add column if not exists "source" text not null default 'portal';

alter table public.staff add column if not exists "id" text;
alter table public.staff add column if not exists "createdAt" timestamptz not null default now();
alter table public.staff add column if not exists updated_at timestamptz not null default now();
alter table public.staff add column if not exists "deletedAt" timestamptz;
alter table public.staff add column if not exists "name" text not null default '';
alter table public.staff add column if not exists "role" text not null default 'reception';
alter table public.staff add column if not exists "pin" text not null default '';
alter table public.staff add column if not exists "monthlySalary" numeric not null default 0;
alter table public.staff add column if not exists "leaveDeduction" numeric not null default 0;

alter table public.inventory add column if not exists "id" text;
alter table public.inventory add column if not exists "createdAt" timestamptz not null default now();
alter table public.inventory add column if not exists updated_at timestamptz not null default now();
alter table public.inventory add column if not exists "deletedAt" timestamptz;
alter table public.inventory add column if not exists "name" text not null default '';
alter table public.inventory add column if not exists "qty" numeric not null default 0;
alter table public.inventory add column if not exists "reorderLevel" numeric not null default 0;
alter table public.inventory add column if not exists "expiry" date;

alter table public.sterilization_log add column if not exists "id" text;
alter table public.sterilization_log add column if not exists "createdAt" timestamptz not null default now();
alter table public.sterilization_log add column if not exists updated_at timestamptz not null default now();
alter table public.sterilization_log add column if not exists "deletedAt" timestamptz;
alter table public.sterilization_log add column if not exists "date" date;
alter table public.sterilization_log add column if not exists "time" text not null default '';
alter table public.sterilization_log add column if not exists "instrumentSet" text not null default '';
alter table public.sterilization_log add column if not exists "method" text not null default 'autoclave';
alter table public.sterilization_log add column if not exists "pouchCount" integer not null default 0;
alter table public.sterilization_log add column if not exists "staffName" text not null default '';
alter table public.sterilization_log add column if not exists "result" text not null default 'pass';
alter table public.sterilization_log add column if not exists "notes" text not null default '';

alter table public.gbp_checks add column if not exists "id" text;
alter table public.gbp_checks add column if not exists "createdAt" timestamptz not null default now();
alter table public.gbp_checks add column if not exists updated_at timestamptz not null default now();
alter table public.gbp_checks add column if not exists "deletedAt" timestamptz;
alter table public.gbp_checks add column if not exists "itemKey" text not null default '';
alter table public.gbp_checks add column if not exists "done" boolean not null default false;
alter table public.gbp_checks add column if not exists "doneAt" timestamptz;

alter table public.licences add column if not exists "id" text;
alter table public.licences add column if not exists "createdAt" timestamptz not null default now();
alter table public.licences add column if not exists updated_at timestamptz not null default now();
alter table public.licences add column if not exists "deletedAt" timestamptz;
alter table public.licences add column if not exists "name" text not null default '';
alter table public.licences add column if not exists "number" text not null default '';
alter table public.licences add column if not exists "issuedOn" date;
alter table public.licences add column if not exists "expiresOn" date;
alter table public.licences add column if not exists "note" text not null default '';

alter table public.packages add column if not exists "id" text;
alter table public.packages add column if not exists "createdAt" timestamptz not null default now();
alter table public.packages add column if not exists updated_at timestamptz not null default now();
alter table public.packages add column if not exists "deletedAt" timestamptz;
alter table public.packages add column if not exists "patientId" text;
alter table public.packages add column if not exists "name" text not null default '';
alter table public.packages add column if not exists "totalSessions" integer not null default 0;
alter table public.packages add column if not exists "price" numeric not null default 0;
alter table public.packages add column if not exists "paid" numeric not null default 0;
alter table public.packages add column if not exists "expiresOn" date;
alter table public.packages add column if not exists "usage" jsonb not null default '[]'::jsonb;

alter table public.bot_conversations add column if not exists "id" text;
alter table public.bot_conversations add column if not exists "createdAt" timestamptz not null default now();
alter table public.bot_conversations add column if not exists updated_at timestamptz not null default now();
alter table public.bot_conversations add column if not exists "deletedAt" timestamptz;
alter table public.bot_conversations add column if not exists "messages" jsonb not null default '[]'::jsonb;
alter table public.bot_conversations add column if not exists "handoff" boolean not null default false;
alter table public.bot_conversations add column if not exists "source" text not null default 'simulator';

alter table public.symptom_guides add column if not exists "id" text;
alter table public.symptom_guides add column if not exists "createdAt" timestamptz not null default now();
alter table public.symptom_guides add column if not exists updated_at timestamptz not null default now();
alter table public.symptom_guides add column if not exists "deletedAt" timestamptz;
alter table public.symptom_guides add column if not exists "key" text not null default '';
alter table public.symptom_guides add column if not exists "qEn" text not null default '';
alter table public.symptom_guides add column if not exists "qHi" text not null default '';
alter table public.symptom_guides add column if not exists "aEn" text not null default '';
alter table public.symptom_guides add column if not exists "aHi" text not null default '';
alter table public.symptom_guides add column if not exists "redFlag" boolean not null default false;
alter table public.symptom_guides add column if not exists "enabled" boolean not null default true;

alter table public.broadcasts add column if not exists "id" text;
alter table public.broadcasts add column if not exists "createdAt" timestamptz not null default now();
alter table public.broadcasts add column if not exists updated_at timestamptz not null default now();
alter table public.broadcasts add column if not exists "deletedAt" timestamptz;
alter table public.broadcasts add column if not exists "templateKey" text not null default '';
alter table public.broadcasts add column if not exists "bodyEn" text not null default '';
alter table public.broadcasts add column if not exists "bodyHi" text not null default '';
alter table public.broadcasts add column if not exists "vars" jsonb not null default '{}'::jsonb;
alter table public.broadcasts add column if not exists "recipientCount" integer not null default 0;
alter table public.broadcasts add column if not exists "status" text not null default 'PENDING_META';

alter table public.social_posts add column if not exists "id" text;
alter table public.social_posts add column if not exists "createdAt" timestamptz not null default now();
alter table public.social_posts add column if not exists updated_at timestamptz not null default now();
alter table public.social_posts add column if not exists "deletedAt" timestamptz;
alter table public.social_posts add column if not exists "date" text not null default '';
alter table public.social_posts add column if not exists "type" text not null default '';
alter table public.social_posts add column if not exists "hook" text not null default '';
alter table public.social_posts add column if not exists "captionEn" text not null default '';
alter table public.social_posts add column if not exists "captionHi" text not null default '';
alter table public.social_posts add column if not exists "status" text not null default 'planned';

alter table public.bmw_log add column if not exists "id" text;
alter table public.bmw_log add column if not exists "createdAt" timestamptz not null default now();
alter table public.bmw_log add column if not exists updated_at timestamptz not null default now();
alter table public.bmw_log add column if not exists "deletedAt" timestamptz;
alter table public.bmw_log add column if not exists "date" text not null default '';
alter table public.bmw_log add column if not exists "category" text not null default 'yellow';
alter table public.bmw_log add column if not exists "weightKg" numeric not null default 0;
alter table public.bmw_log add column if not exists "handoverAgency" text not null default '';
alter table public.bmw_log add column if not exists "receiptNo" text not null default '';

alter table public.equipment add column if not exists "id" text;
alter table public.equipment add column if not exists "createdAt" timestamptz not null default now();
alter table public.equipment add column if not exists updated_at timestamptz not null default now();
alter table public.equipment add column if not exists "deletedAt" timestamptz;
alter table public.equipment add column if not exists "name" text not null default '';
alter table public.equipment add column if not exists "amcExpiry" date;

alter table public.equipment_faults add column if not exists "id" text;
alter table public.equipment_faults add column if not exists "createdAt" timestamptz not null default now();
alter table public.equipment_faults add column if not exists updated_at timestamptz not null default now();
alter table public.equipment_faults add column if not exists "deletedAt" timestamptz;
alter table public.equipment_faults add column if not exists "equipmentId" text not null default '';
alter table public.equipment_faults add column if not exists "issue" text not null default '';
alter table public.equipment_faults add column if not exists "status" text not null default 'open';
alter table public.equipment_faults add column if not exists "reportedAt" timestamptz;
alter table public.equipment_faults add column if not exists "fixedAt" timestamptz;
alter table public.equipment_faults add column if not exists "cost" numeric not null default 0;

alter table public.daily_checklist add column if not exists "id" text;
alter table public.daily_checklist add column if not exists "createdAt" timestamptz not null default now();
alter table public.daily_checklist add column if not exists updated_at timestamptz not null default now();
alter table public.daily_checklist add column if not exists "deletedAt" timestamptz;
alter table public.daily_checklist add column if not exists "date" text not null default '';
alter table public.daily_checklist add column if not exists "items" jsonb not null default '{}'::jsonb;

alter table public.attendance add column if not exists "id" text;
alter table public.attendance add column if not exists "createdAt" timestamptz not null default now();
alter table public.attendance add column if not exists updated_at timestamptz not null default now();
alter table public.attendance add column if not exists "deletedAt" timestamptz;
alter table public.attendance add column if not exists "staffId" text not null default '';
alter table public.attendance add column if not exists "date" text not null default '';
alter table public.attendance add column if not exists "status" text not null default 'present';

alter table public.roster add column if not exists "id" text;
alter table public.roster add column if not exists "createdAt" timestamptz not null default now();
alter table public.roster add column if not exists updated_at timestamptz not null default now();
alter table public.roster add column if not exists "deletedAt" timestamptz;
alter table public.roster add column if not exists "name" text not null default '';
alter table public.roster add column if not exists "role" text not null default 'doctor';
alter table public.roster add column if not exists "weekdays" jsonb not null default '[]'::jsonb;
alter table public.roster add column if not exists "treatments" jsonb not null default '[]'::jsonb;
alter table public.roster add column if not exists "note" text not null default '';

alter table public.care_cards add column if not exists id text;
alter table public.care_cards add column if not exists "treatmentSlug" text not null default '';
alter table public.care_cards add column if not exists "textEn" text not null default '';
alter table public.care_cards add column if not exists "textHi" text not null default '';
alter table public.care_cards add column if not exists "createdAt" timestamptz not null default now();
alter table public.care_cards add column if not exists "deletedAt" timestamptz;
alter table public.care_cards add column if not exists updated_at timestamptz not null default now();

alter table public.perio_charts add column if not exists id text;
alter table public.perio_charts add column if not exists "patientId" text not null default '';
alter table public.perio_charts add column if not exists date text not null default '';
alter table public.perio_charts add column if not exists teeth jsonb not null default '{}'::jsonb;
alter table public.perio_charts add column if not exists note text not null default '';
alter table public.perio_charts add column if not exists "createdAt" timestamptz not null default now();
alter table public.perio_charts add column if not exists "deletedAt" timestamptz;
alter table public.perio_charts add column if not exists updated_at timestamptz not null default now();

alter table public.tooth_charts add column if not exists id text;
alter table public.tooth_charts add column if not exists "patientId" text not null default '';
alter table public.tooth_charts add column if not exists date text not null default '';
alter table public.tooth_charts add column if not exists entries jsonb not null default '{}'::jsonb;
alter table public.tooth_charts add column if not exists note text not null default '';
alter table public.tooth_charts add column if not exists "createdAt" timestamptz not null default now();
alter table public.tooth_charts add column if not exists "deletedAt" timestamptz;
alter table public.tooth_charts add column if not exists updated_at timestamptz not null default now();

alter table public.patient_photos add column if not exists id text;
alter table public.patient_photos add column if not exists "patientId" text not null default '';
alter table public.patient_photos add column if not exists date text not null default '';
alter table public.patient_photos add column if not exists "dataUrl" text not null default '';
alter table public.patient_photos add column if not exists mime text not null default '';
alter table public.patient_photos add column if not exists label text not null default '';
alter table public.patient_photos add column if not exists consent text not null default 'clinical_only';
alter table public.patient_photos add column if not exists "createdAt" timestamptz not null default now();
alter table public.patient_photos add column if not exists "deletedAt" timestamptz;
alter table public.patient_photos add column if not exists updated_at timestamptz not null default now();

alter table public.lab_messages add column if not exists id text;
alter table public.lab_messages add column if not exists "labCaseId" text not null default '';
alter table public.lab_messages add column if not exists text text not null default '';
alter table public.lab_messages add column if not exists "dataUrl" text not null default '';
alter table public.lab_messages add column if not exists author text not null default '';
alter table public.lab_messages add column if not exists "createdAt" timestamptz not null default now();
alter table public.lab_messages add column if not exists "deletedAt" timestamptz;
alter table public.lab_messages add column if not exists updated_at timestamptz not null default now();

alter table public.rx_interactions add column if not exists id text;
alter table public.rx_interactions add column if not exists a text not null default '';
alter table public.rx_interactions add column if not exists b text not null default '';
alter table public.rx_interactions add column if not exists note text not null default '';
alter table public.rx_interactions add column if not exists "createdAt" timestamptz not null default now();
alter table public.rx_interactions add column if not exists "deletedAt" timestamptz;
alter table public.rx_interactions add column if not exists updated_at timestamptz not null default now();

alter table public.profiles add column if not exists id uuid;
alter table public.profiles add column if not exists role text check (role in ('admin', 'doctor', 'reception'));
alter table public.profiles add column if not exists name text not null default '';
alter table public.profiles add column if not exists created_at timestamptz not null default now();

alter table public.site_settings add column if not exists key text;
alter table public.site_settings add column if not exists value jsonb not null default '{}'::jsonb;
alter table public.site_settings add column if not exists updated_at timestamptz not null default now();

alter table public.membership_plans add column if not exists "id" text;
alter table public.membership_plans add column if not exists "createdAt" timestamptz not null default now();
alter table public.membership_plans add column if not exists updated_at timestamptz not null default now();
alter table public.membership_plans add column if not exists "deletedAt" timestamptz;
alter table public.membership_plans add column if not exists "name" text not null default '';
alter table public.membership_plans add column if not exists "price" numeric not null default 0 check ("price" >= 0);
alter table public.membership_plans add column if not exists "validityMonths" integer not null default 12 check ("validityMonths" > 0);
alter table public.membership_plans add column if not exists "benefits" jsonb not null default '[]'::jsonb;

alter table public.memberships add column if not exists "id" text;
alter table public.memberships add column if not exists "createdAt" timestamptz not null default now();
alter table public.memberships add column if not exists updated_at timestamptz not null default now();
alter table public.memberships add column if not exists "deletedAt" timestamptz;
alter table public.memberships add column if not exists "patientId" text;
alter table public.memberships add column if not exists "planId" text;
alter table public.memberships add column if not exists "startDate" date;
alter table public.memberships add column if not exists "endDate" date;
alter table public.memberships add column if not exists "price" numeric not null default 0 check ("price" >= 0);
alter table public.memberships add column if not exists "paid" numeric not null default 0 check ("paid" >= 0);
alter table public.memberships add column if not exists "usage" jsonb not null default '[]'::jsonb;
alter table public.memberships add column if not exists "payments" jsonb not null default '[]'::jsonb;
alter table public.memberships add column if not exists "cancelledAt" timestamptz;
alter table public.memberships add column if not exists "note" text not null default '';

alter table public.instalments add column if not exists "id" text;
alter table public.instalments add column if not exists "createdAt" timestamptz not null default now();
alter table public.instalments add column if not exists updated_at timestamptz not null default now();
alter table public.instalments add column if not exists "deletedAt" timestamptz;
alter table public.instalments add column if not exists "patientId" text;
alter table public.instalments add column if not exists "billId" text not null default '';
alter table public.instalments add column if not exists "total" numeric not null default 0 check ("total" >= 0);
alter table public.instalments add column if not exists "parts" jsonb not null default '[]'::jsonb;
alter table public.instalments add column if not exists "cancelledAt" timestamptz;
alter table public.instalments add column if not exists "note" text not null default '';

alter table public.aligner_cases add column if not exists "id" text;
alter table public.aligner_cases add column if not exists "createdAt" timestamptz not null default now();
alter table public.aligner_cases add column if not exists updated_at timestamptz not null default now();
alter table public.aligner_cases add column if not exists "deletedAt" timestamptz;
alter table public.aligner_cases add column if not exists "patientId" text;
alter table public.aligner_cases add column if not exists "totalTrays" integer not null default 1 check ("totalTrays" > 0);
alter table public.aligner_cases add column if not exists "currentTray" integer not null default 1;
alter table public.aligner_cases add column if not exists "daysPerTray" integer not null default 14 check ("daysPerTray" > 0);
alter table public.aligner_cases add column if not exists "startDate" date;
alter table public.aligner_cases add column if not exists "nextChangeDate" date;
alter table public.aligner_cases add column if not exists "status" text not null default 'active';
alter table public.aligner_cases add column if not exists "note" text not null default '';

alter table public.aligner_checkins add column if not exists "id" text;
alter table public.aligner_checkins add column if not exists "createdAt" timestamptz not null default now();
alter table public.aligner_checkins add column if not exists updated_at timestamptz not null default now();
alter table public.aligner_checkins add column if not exists "deletedAt" timestamptz;
alter table public.aligner_checkins add column if not exists "caseId" text;
alter table public.aligner_checkins add column if not exists "patientId" text;
alter table public.aligner_checkins add column if not exists "date" date;
alter table public.aligner_checkins add column if not exists "tray" integer not null default 1;
alter table public.aligner_checkins add column if not exists "dataUrl" text not null default '';
alter table public.aligner_checkins add column if not exists "consent" text not null default 'clinical_only';
alter table public.aligner_checkins add column if not exists "note" text not null default '';
alter table public.aligner_checkins add column if not exists "doctorNote" text not null default '';

alter table public.teleconsults add column if not exists "id" text;
alter table public.teleconsults add column if not exists "createdAt" timestamptz not null default now();
alter table public.teleconsults add column if not exists updated_at timestamptz not null default now();
alter table public.teleconsults add column if not exists "deletedAt" timestamptz;
alter table public.teleconsults add column if not exists "patientId" text;
alter table public.teleconsults add column if not exists "reason" text not null default '';
alter table public.teleconsults add column if not exists "preferredDate" date;
alter table public.teleconsults add column if not exists "preferredTime" text not null default '';
alter table public.teleconsults add column if not exists "status" text not null default 'requested';
alter table public.teleconsults add column if not exists "consentAt" timestamptz;
alter table public.teleconsults add column if not exists "identityChecked" boolean not null default false;
alter table public.teleconsults add column if not exists "videoLink" text not null default '';
alter table public.teleconsults add column if not exists "notes" text not null default '';
alter table public.teleconsults add column if not exists "approvedAt" timestamptz;
alter table public.teleconsults add column if not exists "doneAt" timestamptz;

alter table public.education_items add column if not exists "id" text;
alter table public.education_items add column if not exists "createdAt" timestamptz not null default now();
alter table public.education_items add column if not exists updated_at timestamptz not null default now();
alter table public.education_items add column if not exists "deletedAt" timestamptz;
alter table public.education_items add column if not exists "title" text not null default '';
alter table public.education_items add column if not exists "titleHi" text not null default '';
alter table public.education_items add column if not exists "body" text not null default '';
alter table public.education_items add column if not exists "bodyHi" text not null default '';
alter table public.education_items add column if not exists "videoUrl" text not null default '';
alter table public.education_items add column if not exists "published" boolean not null default true;

-- ---------------------------------------------------------------------
-- 4. Functions (after tables exist — sql bodies are validated)
-- ---------------------------------------------------------------------
-- Role of the currently signed-in staff user (null when signed out or
-- when the account has no profile row — deny by default).
create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

-- Patient id claim for the portal (Phase B3): an Edge Function verifies
-- the real OTP, then mints a JWT whose app_metadata carries patient_id.
-- Until that exists this returns null and every patient policy denies.
create or replace function public.jwt_patient_id()
returns text
language sql
stable
as $$
  select nullif((select auth.jwt()) -> 'app_metadata' ->> 'patient_id', '');
$$;

-- ---------------------------------------------------------------------
-- 5. Indexes (columns guaranteed by section 3)
-- ---------------------------------------------------------------------
create index if not exists patients_mobile_idx on public.patients ("mobile") where "deletedAt" is null;

create index if not exists appointments_date_chair_idx on public.appointments ("date", "chair") where "deletedAt" is null;

create index if not exists appointments_patient_idx on public.appointments ("patientId");

create index if not exists appointments_mobile_idx on public.appointments ("mobile");

create index if not exists treatment_plans_patient_idx on public.treatment_plans ("patientId");

create index if not exists treatment_plans_status_idx on public.treatment_plans ("status", "createdAt");

create index if not exists treatments_done_patient_idx on public.treatments_done ("patientId", "date");

create index if not exists payments_patient_idx on public.payments ("patientId");

create unique index if not exists payments_invoice_idx on public.payments ("invoiceNo") where "invoiceNo" <> '';

create index if not exists lab_cases_patient_idx on public.lab_cases ("patientId");

create index if not exists lab_cases_status_idx on public.lab_cases ("status");

create index if not exists expenses_date_idx on public.expenses ("date");

create index if not exists prescriptions_patient_idx on public.prescriptions ("patientId", "date");

create index if not exists xrays_patient_idx on public.xrays ("patientId");

create index if not exists consent_forms_patient_idx on public.consent_forms ("patientId");

create index if not exists audit_log_ts_idx on public.audit_log ("ts" desc);

create index if not exists audit_log_entity_idx on public.audit_log ("entity", "entityId");

create index if not exists message_queue_due_idx on public.message_queue ("status", "dueAt") where "deletedAt" is null;

create index if not exists message_queue_appt_idx on public.message_queue ("apptId", "template");

create index if not exists waitlist_status_idx on public.waitlist ("status", "preferredDate") where "deletedAt" is null;

create index if not exists missed_calls_mobile_idx on public.missed_calls ("mobile");

create index if not exists intake_forms_patient_idx on public.intake_forms ("patientId");

create index if not exists inventory_name_idx on public.inventory ("name");

create index if not exists sterilization_log_date_idx on public.sterilization_log ("date") where "deletedAt" is null;

create index if not exists licences_expiry_idx on public.licences ("expiresOn") where "deletedAt" is null;

create index if not exists packages_patient_idx on public.packages ("patientId");

create index if not exists symptom_guides_key_idx on public.symptom_guides ("key") where "deletedAt" is null;

create index if not exists social_posts_date_idx on public.social_posts ("date") where "deletedAt" is null;

create index if not exists bmw_log_date_idx on public.bmw_log ("date") where "deletedAt" is null;

create index if not exists daily_checklist_date_idx on public.daily_checklist ("date") where "deletedAt" is null;

create index if not exists attendance_staff_date_idx on public.attendance ("staffId", "date") where "deletedAt" is null;

create index if not exists memberships_patient_idx on public.memberships ("patientId");

create index if not exists instalments_patient_idx on public.instalments ("patientId");

create index if not exists aligner_cases_patient_idx on public.aligner_cases ("patientId");

create index if not exists aligner_checkins_case_idx on public.aligner_checkins ("caseId");

create index if not exists teleconsults_patient_idx on public.teleconsults ("patientId");

-- ---------------------------------------------------------------------
-- 6. Triggers (drop-if-exists first)
-- ---------------------------------------------------------------------
drop trigger if exists patients_updated on public.patients;
create trigger patients_updated before update on public.patients
  for each row execute function public.set_updated_at();

drop trigger if exists appointments_updated on public.appointments;
create trigger appointments_updated before update on public.appointments
  for each row execute function public.set_updated_at();

drop trigger if exists treatment_plans_updated on public.treatment_plans;
create trigger treatment_plans_updated before update on public.treatment_plans
  for each row execute function public.set_updated_at();

drop trigger if exists treatments_done_updated on public.treatments_done;
create trigger treatments_done_updated before update on public.treatments_done
  for each row execute function public.set_updated_at();

drop trigger if exists payments_updated on public.payments;
create trigger payments_updated before update on public.payments
  for each row execute function public.set_updated_at();

drop trigger if exists lab_cases_updated on public.lab_cases;
create trigger lab_cases_updated before update on public.lab_cases
  for each row execute function public.set_updated_at();

drop trigger if exists expenses_updated on public.expenses;
create trigger expenses_updated before update on public.expenses
  for each row execute function public.set_updated_at();

drop trigger if exists prescriptions_updated on public.prescriptions;
create trigger prescriptions_updated before update on public.prescriptions
  for each row execute function public.set_updated_at();

drop trigger if exists xrays_updated on public.xrays;
create trigger xrays_updated before update on public.xrays
  for each row execute function public.set_updated_at();

drop trigger if exists consent_forms_updated on public.consent_forms;
create trigger consent_forms_updated before update on public.consent_forms
  for each row execute function public.set_updated_at();

drop trigger if exists message_queue_updated on public.message_queue;
create trigger message_queue_updated before update on public.message_queue
  for each row execute function public.set_updated_at();

drop trigger if exists waitlist_updated on public.waitlist;
create trigger waitlist_updated before update on public.waitlist
  for each row execute function public.set_updated_at();

drop trigger if exists missed_calls_updated on public.missed_calls;
create trigger missed_calls_updated before update on public.missed_calls
  for each row execute function public.set_updated_at();

drop trigger if exists intake_forms_updated on public.intake_forms;
create trigger intake_forms_updated before update on public.intake_forms
  for each row execute function public.set_updated_at();

drop trigger if exists staff_updated on public.staff;
create trigger staff_updated before update on public.staff
  for each row execute function public.set_updated_at();

drop trigger if exists inventory_updated on public.inventory;
create trigger inventory_updated before update on public.inventory
  for each row execute function public.set_updated_at();

drop trigger if exists sterilization_log_updated on public.sterilization_log;
create trigger sterilization_log_updated before update on public.sterilization_log
  for each row execute function public.set_updated_at();

drop trigger if exists gbp_checks_updated on public.gbp_checks;
create trigger gbp_checks_updated before update on public.gbp_checks
  for each row execute function public.set_updated_at();

drop trigger if exists licences_updated on public.licences;
create trigger licences_updated before update on public.licences
  for each row execute function public.set_updated_at();

drop trigger if exists packages_updated on public.packages;
create trigger packages_updated before update on public.packages
  for each row execute function public.set_updated_at();

drop trigger if exists bot_conversations_updated on public.bot_conversations;
create trigger bot_conversations_updated before update on public.bot_conversations
  for each row execute function public.set_updated_at();

drop trigger if exists symptom_guides_updated on public.symptom_guides;
create trigger symptom_guides_updated before update on public.symptom_guides
  for each row execute function public.set_updated_at();

drop trigger if exists broadcasts_updated on public.broadcasts;
create trigger broadcasts_updated before update on public.broadcasts
  for each row execute function public.set_updated_at();

drop trigger if exists social_posts_updated on public.social_posts;
create trigger social_posts_updated before update on public.social_posts
  for each row execute function public.set_updated_at();

drop trigger if exists bmw_log_updated on public.bmw_log;
create trigger bmw_log_updated before update on public.bmw_log
  for each row execute function public.set_updated_at();

drop trigger if exists equipment_updated on public.equipment;
create trigger equipment_updated before update on public.equipment
  for each row execute function public.set_updated_at();

drop trigger if exists equipment_faults_updated on public.equipment_faults;
create trigger equipment_faults_updated before update on public.equipment_faults
  for each row execute function public.set_updated_at();

drop trigger if exists daily_checklist_updated on public.daily_checklist;
create trigger daily_checklist_updated before update on public.daily_checklist
  for each row execute function public.set_updated_at();

drop trigger if exists attendance_updated on public.attendance;
create trigger attendance_updated before update on public.attendance
  for each row execute function public.set_updated_at();

drop trigger if exists roster_updated on public.roster;
create trigger roster_updated before update on public.roster
  for each row execute function public.set_updated_at();

drop trigger if exists care_cards_updated on public.care_cards;
create trigger care_cards_updated before update on public.care_cards
  for each row execute function public.set_updated_at();

drop trigger if exists perio_charts_updated on public.perio_charts;
create trigger perio_charts_updated before update on public.perio_charts
  for each row execute function public.set_updated_at();

drop trigger if exists tooth_charts_updated on public.tooth_charts;
create trigger tooth_charts_updated before update on public.tooth_charts
  for each row execute function public.set_updated_at();

drop trigger if exists patient_photos_updated on public.patient_photos;
create trigger patient_photos_updated before update on public.patient_photos
  for each row execute function public.set_updated_at();

drop trigger if exists lab_messages_updated on public.lab_messages;
create trigger lab_messages_updated before update on public.lab_messages
  for each row execute function public.set_updated_at();

drop trigger if exists rx_interactions_updated on public.rx_interactions;
create trigger rx_interactions_updated before update on public.rx_interactions
  for each row execute function public.set_updated_at();

drop trigger if exists membership_plans_updated on public.membership_plans;
create trigger membership_plans_updated before update on public.membership_plans
  for each row execute function public.set_updated_at();

drop trigger if exists memberships_updated on public.memberships;
create trigger memberships_updated before update on public.memberships
  for each row execute function public.set_updated_at();

drop trigger if exists instalments_updated on public.instalments;
create trigger instalments_updated before update on public.instalments
  for each row execute function public.set_updated_at();

drop trigger if exists aligner_cases_updated on public.aligner_cases;
create trigger aligner_cases_updated before update on public.aligner_cases
  for each row execute function public.set_updated_at();

drop trigger if exists aligner_checkins_updated on public.aligner_checkins;
create trigger aligner_checkins_updated before update on public.aligner_checkins
  for each row execute function public.set_updated_at();

drop trigger if exists teleconsults_updated on public.teleconsults;
create trigger teleconsults_updated before update on public.teleconsults
  for each row execute function public.set_updated_at();

drop trigger if exists education_items_updated on public.education_items;
create trigger education_items_updated before update on public.education_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 7. Row level security on/off switches (idempotent)
-- ---------------------------------------------------------------------
-- staff (demo PIN table): NO client grants at all — service_role only.
-- Hard DELETE is granted nowhere else: the app soft-deletes.
-- ---- enable RLS everywhere ----
alter table public.patients        enable row level security;

alter table public.appointments    enable row level security;

alter table public.treatment_plans enable row level security;

alter table public.treatments_done enable row level security;

alter table public.payments        enable row level security;

alter table public.lab_cases       enable row level security;

alter table public.expenses        enable row level security;

alter table public.prescriptions   enable row level security;

alter table public.xrays           enable row level security;

alter table public.consent_forms   enable row level security;

alter table public.audit_log       enable row level security;

alter table public.message_queue   enable row level security;

alter table public.waitlist        enable row level security;

alter table public.missed_calls    enable row level security;

alter table public.intake_forms    enable row level security;

alter table public.staff           enable row level security;

alter table public.inventory       enable row level security;

alter table public.sterilization_log enable row level security;

alter table public.gbp_checks      enable row level security;

alter table public.licences        enable row level security;

alter table public.packages        enable row level security;

alter table public.bot_conversations enable row level security;

alter table public.symptom_guides   enable row level security;

alter table public.broadcasts      enable row level security;

alter table public.social_posts    enable row level security;

alter table public.bmw_log         enable row level security;

alter table public.equipment       enable row level security;

alter table public.equipment_faults enable row level security;

alter table public.daily_checklist enable row level security;

alter table public.attendance      enable row level security;

alter table public.roster          enable row level security;

alter table public.care_cards      enable row level security;

alter table public.perio_charts    enable row level security;

alter table public.tooth_charts    enable row level security;

alter table public.patient_photos  enable row level security;

alter table public.lab_messages    enable row level security;

alter table public.rx_interactions enable row level security;

alter table public.profiles        enable row level security;

alter table public.site_settings   enable row level security;

-- RLS: deny-by-default; staff full access; patients read (and, for
-- check-ins/requests, insert) ONLY their own rows via JWT claim.
alter table public.membership_plans enable row level security;

alter table public.memberships      enable row level security;

alter table public.instalments      enable row level security;

alter table public.aligner_cases    enable row level security;

alter table public.aligner_checkins enable row level security;

alter table public.teleconsults     enable row level security;

alter table public.education_items  enable row level security;

-- ---------------------------------------------------------------------
-- FORCE RLS (security audit 2026-12-03): ENABLE alone lets the table
-- owner bypass policies. FORCE closes that too — PostgREST roles
-- (anon/authenticated) are unaffected, service_role still bypasses
-- by design for dashboard/maintenance work.
alter table public.aligner_cases force row level security;

alter table public.aligner_checkins force row level security;

alter table public.appointments force row level security;

alter table public.attendance force row level security;

alter table public.audit_log force row level security;

alter table public.bmw_log force row level security;

alter table public.bot_conversations force row level security;

alter table public.broadcasts force row level security;

alter table public.care_cards force row level security;

alter table public.consent_forms force row level security;

alter table public.daily_checklist force row level security;

alter table public.education_items force row level security;

alter table public.equipment force row level security;

alter table public.equipment_faults force row level security;

alter table public.expenses force row level security;

alter table public.gbp_checks force row level security;

alter table public.instalments force row level security;

alter table public.intake_forms force row level security;

alter table public.inventory force row level security;

alter table public.lab_cases force row level security;

alter table public.lab_messages force row level security;

alter table public.licences force row level security;

alter table public.membership_plans force row level security;

alter table public.memberships force row level security;

alter table public.message_queue force row level security;

alter table public.missed_calls force row level security;

alter table public.packages force row level security;

alter table public.patient_photos force row level security;

alter table public.patients force row level security;

alter table public.payments force row level security;

alter table public.perio_charts force row level security;

alter table public.tooth_charts force row level security;

alter table public.prescriptions force row level security;

alter table public.profiles force row level security;

alter table public.roster force row level security;

alter table public.rx_interactions force row level security;

alter table public.site_settings force row level security;

alter table public.social_posts force row level security;

alter table public.staff force row level security;

alter table public.sterilization_log force row level security;

alter table public.symptom_guides force row level security;

alter table public.teleconsults force row level security;

alter table public.treatment_plans force row level security;

alter table public.treatments_done force row level security;

alter table public.waitlist force row level security;

alter table public.xrays force row level security;

-- ---------------------------------------------------------------------
-- 8. Grants (revoke-all then grant-back; idempotent)
-- ---------------------------------------------------------------------
-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================
-- Activation order (honest, staged — see BACKEND_LAUNCH_RUNBOOK.md):
--   STAGE 0 (schema day): everything below is live immediately.
--     * anon (public website, publishable key): can INSERT one booking
--       into appointments and NOTHING else. No reads of any patient
--       data, ever. This closes the IDOR class (patient A reading
--       patient B) at the database, not in app code.
--     * authenticated staff: full clinical access per role (below).
--       Until staff actually sign in via Supabase Auth, staff writes
--       from the app keep working LOCALLY and background sync of staff
--       entities will be refused by RLS (403) and parked in the app's
--       sync outbox — visible, retryable, never silently lost. Do NOT
--       "fix" that by opening anon writes on clinical tables.
--   STAGE 1 (staff Auth wired): create auth users + profiles rows;
--     the same policies now serve real staff sessions.
--   STAGE 2 (portal real OTP): Edge Function mints patient JWTs;
--     jwt_patient_id() policies below start matching. Until then the
--     portal stays in demo-OTP local mode and these policies deny all.
--
-- Grants first (official Supabase guidance: new tables on existing
-- projects arrive with broad default grants — revoke, then grant back
-- only what each role needs), then one policy per operation.
-- =====================================================================
-- ---- grants: revoke everything, grant back the minimum ----
revoke all on all tables in schema public from anon, authenticated;

-- anon: booking insert only (+ nothing else anywhere)
grant insert on public.appointments to anon;

-- authenticated staff: clinical tables (policies still gate every row)
grant select, insert, update on public.patients        to authenticated;

grant select, insert, update on public.appointments    to authenticated;

grant select, insert, update on public.treatment_plans to authenticated;

grant select, insert, update on public.treatments_done to authenticated;

grant select, insert, update on public.payments        to authenticated;

grant select, insert, update on public.lab_cases       to authenticated;

grant select, insert, update on public.expenses        to authenticated;

grant select, insert, update on public.prescriptions   to authenticated;

grant select, insert, update on public.xrays           to authenticated;

grant select, insert, update on public.consent_forms   to authenticated;

grant select, insert, update on public.message_queue   to authenticated;

grant select, insert, update on public.waitlist        to authenticated;

grant select, insert, update on public.missed_calls    to authenticated;

grant select, insert, update on public.intake_forms    to authenticated;

grant select, insert, update, delete on public.inventory to authenticated;

grant select, insert, update on public.sterilization_log to authenticated;

grant select, insert, update on public.gbp_checks        to authenticated;

grant select, insert, update on public.licences          to authenticated;

grant select, insert, update on public.packages          to authenticated;

grant select, insert, update on public.bot_conversations to authenticated;

grant select on public.symptom_guides to anon;

grant select, insert, update on public.symptom_guides to authenticated;

grant select, insert, update on public.broadcasts    to authenticated;

grant select, insert, update on public.social_posts  to authenticated;

grant select, insert, update on public.bmw_log       to authenticated;

grant select, insert, update on public.equipment     to authenticated;

grant select, insert, update on public.equipment_faults to authenticated;

grant select, insert, update on public.daily_checklist to authenticated;

grant select, insert, update on public.attendance    to authenticated;

grant select, insert, update on public.roster        to authenticated;

grant select, insert, update on public.care_cards    to authenticated;

grant select, insert, update on public.perio_charts   to authenticated;

grant select, insert, update on public.tooth_charts   to authenticated;

grant select, insert, update on public.patient_photos to authenticated;

grant select, insert, update on public.lab_messages   to authenticated;

grant select, insert, update on public.rx_interactions to authenticated;

grant select, insert on public.audit_log               to authenticated;

grant select on public.profiles                        to authenticated;

grant select, insert, update on public.site_settings  to authenticated;

grant select, insert, update on public.membership_plans to authenticated;

grant select, insert, update on public.memberships      to authenticated;

grant select, insert, update on public.instalments      to authenticated;

grant select, insert, update on public.aligner_cases    to authenticated;

grant select, insert, update on public.aligner_checkins to authenticated;

grant select, insert, update on public.teleconsults     to authenticated;

grant select, insert, update on public.education_items  to authenticated;

-- ---------------------------------------------------------------------
-- 9. Policies (drop-if-exists first; columns guaranteed above)
-- ---------------------------------------------------------------------
drop policy if exists anon_insert_booking on public.appointments;
-- ---- helper predicates (wrapped in select for initPlan caching) ----
-- staff: signed in AND has a profiles row with a known role.
-- NOTE: policies below call (select public.staff_role()) so Postgres
-- evaluates it once per statement (official RLS performance pattern).
-- ============================ ANON ============================
-- Public booking: insert-only, and the row must look like a fresh
-- public booking (valid Indian mobile, Pending, not deleted, no
-- patient link forged by the client — staff/app links it later).
-- NOTE: the client sends these with Prefer: resolution=ignore-duplicates
-- (plain INSERT … ON CONFLICT DO NOTHING) because merge-duplicates
-- would need UPDATE privilege, which anon must never have.
create policy anon_insert_booking on public.appointments
  for insert to anon
  with check (
    "status" = 'Pending'
    and "deletedAt" is null
    and "mobile" ~ '^[6-9][0-9]{9}$'
    and "patientId" is null
    and "portalRequest" = ''
  );

drop policy if exists profiles_select_own on public.profiles;
-- No anon SELECT/UPDATE/DELETE policy anywhere: with RLS on and no
-- matching policy, anon reads return zero rows. Patient data is never
-- readable with the publishable key alone.
-- ============================ STAFF ============================
-- profiles: a staff user can read only their own profile row.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists staff_patients_select on public.patients;
-- Clinical tables: any recognised staff role can read/write, EXCEPT
-- expenses (admin only — mirrors backend.js ADMIN_ONLY_ENTITIES) and
-- audit_log reads (admin/doctor only). Role refusals for erasure /
-- export / payment-void stay enforced in the app data layer + audit
-- today; column-level RLS for those is a documented Phase B hardening
-- item (see runbook "known limits").
-- patients
create policy staff_patients_select on public.patients for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_patients_insert on public.patients;
create policy staff_patients_insert on public.patients for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_patients_update on public.patients;
create policy staff_patients_update on public.patients for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_appointments_select on public.appointments;
-- appointments
create policy staff_appointments_select on public.appointments for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_appointments_insert on public.appointments;
create policy staff_appointments_insert on public.appointments for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_appointments_update on public.appointments;
create policy staff_appointments_update on public.appointments for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_plans_select on public.treatment_plans;
-- treatment_plans
create policy staff_plans_select on public.treatment_plans for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_plans_insert on public.treatment_plans;
create policy staff_plans_insert on public.treatment_plans for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_plans_update on public.treatment_plans;
create policy staff_plans_update on public.treatment_plans for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_done_select on public.treatments_done;
-- treatments_done
create policy staff_done_select on public.treatments_done for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_done_insert on public.treatments_done;
create policy staff_done_insert on public.treatments_done for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_done_update on public.treatments_done;
create policy staff_done_update on public.treatments_done for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_payments_select on public.payments;
-- payments (void-entry guard stays app-layer + audit for now)
create policy staff_payments_select on public.payments for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_payments_insert on public.payments;
create policy staff_payments_insert on public.payments for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_payments_update on public.payments;
create policy staff_payments_update on public.payments for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_lab_select on public.lab_cases;
-- lab_cases
create policy staff_lab_select on public.lab_cases for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_lab_insert on public.lab_cases;
create policy staff_lab_insert on public.lab_cases for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_lab_update on public.lab_cases;
create policy staff_lab_update on public.lab_cases for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists admin_expenses_select on public.expenses;
-- expenses: ADMIN ONLY (mirrors backend.js ADMIN_ONLY_ENTITIES)
create policy admin_expenses_select on public.expenses for select to authenticated
  using ((select public.staff_role()) = 'admin');

drop policy if exists admin_expenses_insert on public.expenses;
create policy admin_expenses_insert on public.expenses for insert to authenticated
  with check ((select public.staff_role()) = 'admin');

drop policy if exists admin_expenses_update on public.expenses;
create policy admin_expenses_update on public.expenses for update to authenticated
  using ((select public.staff_role()) = 'admin')
  with check ((select public.staff_role()) = 'admin');

drop policy if exists staff_rx_select on public.prescriptions;
-- prescriptions
create policy staff_rx_select on public.prescriptions for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_rx_insert on public.prescriptions;
create policy staff_rx_insert on public.prescriptions for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_rx_update on public.prescriptions;
create policy staff_rx_update on public.prescriptions for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_xrays_select on public.xrays;
-- xrays
create policy staff_xrays_select on public.xrays for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_xrays_insert on public.xrays;
create policy staff_xrays_insert on public.xrays for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_xrays_update on public.xrays;
create policy staff_xrays_update on public.xrays for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_consent_select on public.consent_forms;
-- consent_forms
create policy staff_consent_select on public.consent_forms for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_consent_insert on public.consent_forms;
create policy staff_consent_insert on public.consent_forms for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_consent_update on public.consent_forms;
create policy staff_consent_update on public.consent_forms for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_msgq_select on public.message_queue;
-- message_queue
create policy staff_msgq_select on public.message_queue for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_msgq_insert on public.message_queue;
create policy staff_msgq_insert on public.message_queue for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_msgq_update on public.message_queue;
create policy staff_msgq_update on public.message_queue for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_waitlist_select on public.waitlist;
-- waitlist
create policy staff_waitlist_select on public.waitlist for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_waitlist_insert on public.waitlist;
create policy staff_waitlist_insert on public.waitlist for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_waitlist_update on public.waitlist;
create policy staff_waitlist_update on public.waitlist for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_missed_select on public.missed_calls;
-- missed_calls
create policy staff_missed_select on public.missed_calls for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_missed_insert on public.missed_calls;
create policy staff_missed_insert on public.missed_calls for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_missed_update on public.missed_calls;
create policy staff_missed_update on public.missed_calls for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_intake_select on public.intake_forms;
-- intake_forms
create policy staff_intake_select on public.intake_forms for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_intake_insert on public.intake_forms;
create policy staff_intake_insert on public.intake_forms for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_intake_update on public.intake_forms;
create policy staff_intake_update on public.intake_forms for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_inventory_select on public.inventory;
-- inventory (the one entity the app hard-deletes via remove())
create policy staff_inventory_select on public.inventory for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_inventory_insert on public.inventory;
create policy staff_inventory_insert on public.inventory for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_inventory_update on public.inventory;
create policy staff_inventory_update on public.inventory for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_inventory_delete on public.inventory;
create policy staff_inventory_delete on public.inventory for delete to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ster_select on public.sterilization_log;
-- sterilization_log: all staff (daily CSSD register)
create policy staff_ster_select on public.sterilization_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ster_insert on public.sterilization_log;
create policy staff_ster_insert on public.sterilization_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ster_update on public.sterilization_log;
create policy staff_ster_update on public.sterilization_log for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_gbp_select on public.gbp_checks;
-- gbp_checks: admin + doctor (matches Admin UI role gating)
create policy staff_gbp_select on public.gbp_checks for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_gbp_insert on public.gbp_checks;
create policy staff_gbp_insert on public.gbp_checks for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_gbp_update on public.gbp_checks;
create policy staff_gbp_update on public.gbp_checks for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'))
  with check ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_lic_select on public.licences;
-- licences: admin + doctor (matches Admin UI role gating)
create policy staff_lic_select on public.licences for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_lic_insert on public.licences;
create policy staff_lic_insert on public.licences for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_lic_update on public.licences;
create policy staff_lic_update on public.licences for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'))
  with check ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_pkg_select on public.packages;
-- packages: staff manage; patient portal reads own rows (Phase B3 policy below)
create policy staff_pkg_select on public.packages for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_pkg_insert on public.packages;
create policy staff_pkg_insert on public.packages for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_pkg_update on public.packages;
create policy staff_pkg_update on public.packages for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bot_select on public.bot_conversations;
-- bot_conversations: all staff (simulator + future WhatsApp log)
create policy staff_bot_select on public.bot_conversations for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bot_insert on public.bot_conversations;
create policy staff_bot_insert on public.bot_conversations for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bot_update on public.bot_conversations;
create policy staff_bot_update on public.bot_conversations for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists anon_guides_select on public.symptom_guides;
-- symptom_guides: PUBLIC information content (doctor-approved fixed
-- answers, no patient data). Anon may read ENABLED, non-deleted rows
-- so the public website can render the guide at backend phase; this
-- is the one deliberate anon-SELECT exception. Writes are staff-only.
create policy anon_guides_select on public.symptom_guides for select to anon
  using ("enabled" = true and "deletedAt" is null);

drop policy if exists staff_guides_select on public.symptom_guides;
create policy staff_guides_select on public.symptom_guides for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_guides_insert on public.symptom_guides;
create policy staff_guides_insert on public.symptom_guides for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_guides_update on public.symptom_guides;
create policy staff_guides_update on public.symptom_guides for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_broadcasts_select on public.broadcasts;
-- broadcasts + social_posts: staff-only operational content, no
-- patient rows (recipient mobiles live only in message_queue).
create policy staff_broadcasts_select on public.broadcasts for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_broadcasts_insert on public.broadcasts;
create policy staff_broadcasts_insert on public.broadcasts for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_broadcasts_update on public.broadcasts;
create policy staff_broadcasts_update on public.broadcasts for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_social_select on public.social_posts;
create policy staff_social_select on public.social_posts for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_social_insert on public.social_posts;
create policy staff_social_insert on public.social_posts for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_social_update on public.social_posts;
create policy staff_social_update on public.social_posts for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bmw_select on public.bmw_log;
-- operations tables (bmw_log, equipment, equipment_faults,
-- daily_checklist, attendance, roster): staff-only operational data.
create policy staff_bmw_select on public.bmw_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bmw_insert on public.bmw_log;
create policy staff_bmw_insert on public.bmw_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_bmw_update on public.bmw_log;
create policy staff_bmw_update on public.bmw_log for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eq_select on public.equipment;
create policy staff_eq_select on public.equipment for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eq_insert on public.equipment;
create policy staff_eq_insert on public.equipment for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eq_update on public.equipment;
create policy staff_eq_update on public.equipment for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eqf_select on public.equipment_faults;
create policy staff_eqf_select on public.equipment_faults for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eqf_insert on public.equipment_faults;
create policy staff_eqf_insert on public.equipment_faults for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_eqf_update on public.equipment_faults;
create policy staff_eqf_update on public.equipment_faults for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_chk_select on public.daily_checklist;
create policy staff_chk_select on public.daily_checklist for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_chk_insert on public.daily_checklist;
create policy staff_chk_insert on public.daily_checklist for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_chk_update on public.daily_checklist;
create policy staff_chk_update on public.daily_checklist for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_att_select on public.attendance;
create policy staff_att_select on public.attendance for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_att_insert on public.attendance;
create policy staff_att_insert on public.attendance for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_att_update on public.attendance;
create policy staff_att_update on public.attendance for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ros_select on public.roster;
create policy staff_ros_select on public.roster for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ros_insert on public.roster;
create policy staff_ros_insert on public.roster for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_ros_update on public.roster;
create policy staff_ros_update on public.roster for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_cc_select on public.care_cards;
create policy staff_cc_select on public.care_cards for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_cc_insert on public.care_cards;
create policy staff_cc_insert on public.care_cards for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_cc_update on public.care_cards;
create policy staff_cc_update on public.care_cards for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_cc_select on public.care_cards;
create policy patient_cc_select on public.care_cards for select to authenticated
  using ((select public.jwt_patient_id()) is not null);

drop policy if exists staff_perio_all on public.perio_charts;
-- perio_charts + patient_photos: staff full, patient reads OWN rows only
create policy staff_perio_all on public.perio_charts for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_perio_select on public.perio_charts;
create policy patient_perio_select on public.perio_charts for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_toothchart_all on public.tooth_charts;
-- tooth_charts: staff full, patient reads OWN rows only (same as perio)
create policy staff_toothchart_all on public.tooth_charts for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_toothchart_select on public.tooth_charts;
create policy patient_toothchart_select on public.tooth_charts for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_photos_all on public.patient_photos;
create policy staff_photos_all on public.patient_photos for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_photos_select on public.patient_photos;
create policy patient_photos_select on public.patient_photos for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_labmsg_all on public.lab_messages;
-- lab_messages + rx_interactions: staff only (no patient access)
create policy staff_labmsg_all on public.lab_messages for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_rxint_all on public.rx_interactions;
create policy staff_rxint_all on public.rx_interactions for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_audit_insert on public.audit_log;
-- audit_log: staff may APPEND; only admin/doctor may read; nobody may
-- update or delete through the API (append-only trail).
create policy staff_audit_insert on public.audit_log for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_audit_select on public.audit_log;
create policy staff_audit_select on public.audit_log for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor'));

drop policy if exists staff_settings_select on public.site_settings;
-- site_settings: staff write, staff read. (Public read of settings is
-- added ONLY when the site actually reads settings server-side —
-- Phase B wiring step; until then no public read is needed.)
create policy staff_settings_select on public.site_settings for select to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_settings_insert on public.site_settings;
create policy staff_settings_insert on public.site_settings for insert to authenticated
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_settings_update on public.site_settings;
create policy staff_settings_update on public.site_settings for update to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_patients_select on public.patients;
-- staff (demo PIN table): RLS on, ZERO policies, ZERO grants →
-- reachable only by service_role (server-side). Intentional.
-- ============================ PATIENT PORTAL ============================
-- Phase B3 (real OTP → Edge Function mints JWT with
-- app_metadata.patient_id). A patient can touch ONLY rows whose
-- "patientId" equals their claim. Patient A can never read patient B:
-- the check is the JWT claim, not anything the client sends in the
-- query. Until the Edge Function exists, jwt_patient_id() is null and
-- every policy below matches zero rows (deny by default).
-- NOTE: these policies are for role \`authenticated\` because a patient
-- JWT is an authenticated session. Staff policies above also target
-- \`authenticated\` but require a profiles role, which patients don't
-- have — the two sets cannot cross-match.
-- own profile row (read-only)
create policy patient_patients_select on public.patients for select to authenticated
  using ("id" = (select public.jwt_patient_id()));

drop policy if exists patient_appointments_select on public.appointments;
-- own appointments: read + portal request updates
-- (column-level restriction to portalRequest* is app-layer today;
--  DB trigger hardening is a documented Phase B item — see runbook)
create policy patient_appointments_select on public.appointments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_appointments_update on public.appointments;
create policy patient_appointments_update on public.appointments for update to authenticated
  using ("patientId" = (select public.jwt_patient_id()))
  with check ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_plans_select on public.treatment_plans;
-- own clinical reads
create policy patient_plans_select on public.treatment_plans for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_done_select on public.treatments_done;
create policy patient_done_select on public.treatments_done for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_payments_select on public.payments;
create policy patient_payments_select on public.payments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_packages_select on public.packages;
create policy patient_packages_select on public.packages for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_rx_select on public.prescriptions;
create policy patient_rx_select on public.prescriptions for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_xrays_select on public.xrays;
create policy patient_xrays_select on public.xrays for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_intake_select on public.intake_forms;
-- own intake + consent: read own, insert own
create policy patient_intake_select on public.intake_forms for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_intake_insert on public.intake_forms;
create policy patient_intake_insert on public.intake_forms for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_consent_select on public.consent_forms;
create policy patient_consent_select on public.consent_forms for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_consent_insert on public.consent_forms;
create policy patient_consent_insert on public.consent_forms for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_mplans_all on public.membership_plans;
create policy staff_mplans_all on public.membership_plans for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists staff_mships_all on public.memberships;
create policy staff_mships_all on public.memberships for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_mships_select on public.memberships;
create policy patient_mships_select on public.memberships for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_inst_all on public.instalments;
create policy staff_inst_all on public.instalments for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_inst_select on public.instalments;
create policy patient_inst_select on public.instalments for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_alc_all on public.aligner_cases;
create policy staff_alc_all on public.aligner_cases for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_alc_select on public.aligner_cases;
create policy patient_alc_select on public.aligner_cases for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_alk_all on public.aligner_checkins;
create policy staff_alk_all on public.aligner_checkins for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_alk_select on public.aligner_checkins;
create policy patient_alk_select on public.aligner_checkins for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_alk_insert on public.aligner_checkins;
create policy patient_alk_insert on public.aligner_checkins for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_tc_all on public.teleconsults;
create policy staff_tc_all on public.teleconsults for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_tc_select on public.teleconsults;
create policy patient_tc_select on public.teleconsults for select to authenticated
  using ("patientId" = (select public.jwt_patient_id()));

drop policy if exists patient_tc_insert on public.teleconsults;
create policy patient_tc_insert on public.teleconsults for insert to authenticated
  with check ("patientId" = (select public.jwt_patient_id()));

drop policy if exists staff_edu_all on public.education_items;
create policy staff_edu_all on public.education_items for all to authenticated
  using ((select public.staff_role()) in ('admin', 'doctor', 'reception'))
  with check ((select public.staff_role()) in ('admin', 'doctor', 'reception'));

drop policy if exists patient_edu_select on public.education_items;
create policy patient_edu_select on public.education_items for select to authenticated
  using ((select public.jwt_patient_id()) is not null and "published" = true);

-- Tell PostgREST to reload its schema cache so the new tables are
-- visible to the Data API immediately (belt-and-braces: Supabase
-- also watches DDL, but a stale cache after a big paste is a known
-- cause of "table not found" right after setup). Added 2026-12-03.
notify pgrst, 'reload schema';
`,P=n();function F(){let{t:e}=a(),{settings:t,updateSettings:n}=o(),[i,h]=(0,j.useState)(t.supabaseUrl||``),[_,v]=(0,j.useState)(t.supabaseKey||``),[y,b]=(0,j.useState)(null),[S,w]=(0,j.useState)(!1),[O,k]=(0,j.useState)(!1),[A,F]=(0,j.useState)(``),[I,L]=(0,j.useState)(()=>c()),[R,z]=(0,j.useState)(()=>x()),[B,V]=(0,j.useState)(``),H=()=>{L(c()),z(x())};(0,j.useEffect)(()=>{let e=!0;return(async()=>{try{let t=(await caches.keys()).filter(e=>e.startsWith(`shivaaye-`));e&&V(t.length?t.join(`, `):`none`)}catch{e&&V(`n/a`)}})(),()=>{e=!1}},[]),(0,j.useEffect)(()=>{let e=()=>H();return window.addEventListener(f,e),()=>window.removeEventListener(f,e)},[]),(0,j.useEffect)(()=>{let e=!0;return C().catch(()=>{}).finally(()=>{e&&H()}),()=>{e=!1}},[]),(0,j.useEffect)(()=>{h(t.supabaseUrl||``),v(t.supabaseKey||``)},[t.supabaseUrl,t.supabaseKey]);let U=t=>t===`both`?e.sbErrBoth:t===`url`?e.sbErrUrl:t===`secret`?e.sbErrSecret:e.sbErrKey;function W(){let e=p(i,_);e.ok?(n({...t,supabaseUrl:e.empty?``:e.url,supabaseKey:e.empty?``:e.key,supabaseLastTest:``,supabaseLastTestAt:``}),l(),H(),w(!0),setTimeout(()=>w(!1),2500)):b({ok:!1,msg:U(e.error)})}async function G(){let a=p(i,_);if(a.empty&&m()){b(`testing`);let t=await s(g.url,g.anonKey);t.ok?b({ok:!0,msg:e.sbTestOk}):t.step===`key`?b({ok:!1,msg:r(e.sbTestKeyFail,{n:t.status})}):t.step===`schema`?b({ok:!1,msg:e.sbTestSchemaFail}):t.step===`schema-outdated`?b({ok:!1,msg:e.sbTestSchemaOutdated}):b({ok:!1,msg:e.sbTestNetFail}),H();return}if(!a.ok||a.empty){b({ok:!1,msg:U(a.error||`both`)});return}b(`testing`);let o=await s(a.url,a.key);o.ok?b({ok:!0,msg:e.sbTestOk}):o.step===`key`?b({ok:!1,msg:r(e.sbTestKeyFail,{n:o.status})}):o.step===`schema`?b({ok:!1,msg:e.sbTestSchemaFail}):o.step===`schema-outdated`?b({ok:!1,msg:e.sbTestSchemaOutdated}):b({ok:!1,msg:e.sbTestNetFail}),a.url===t.supabaseUrl&&a.key===t.supabaseKey&&n({...t,supabaseLastTest:o.ok?`ok`:`fail`,supabaseLastTestAt:new Date().toISOString()}),H()}let[K,q]=(0,j.useState)(``);(0,j.useEffect)(()=>{if(!K)return;let e=setTimeout(()=>q(``),2e3);return()=>clearTimeout(e)},[K]);async function J(t,n){let r=await T(t);r&&q(n),b(r?{ok:!0,msg:e.sbSqlCopied}:{ok:!1,msg:e.sbTestNetFail})}function Y(e,t){let n=URL.createObjectURL(new Blob([e],{type:`text/plain;charset=utf-8`})),r=document.createElement(`a`);r.href=n,r.download=t,document.body.appendChild(r),r.click(),document.body.removeChild(r),URL.revokeObjectURL(n)}async function te(){if(!O){k(!0),F(``);try{let t=await u();F(t.ok?e.osMigrateOk:e.osMigrateFail)}catch{F(e.osMigrateFail)}finally{k(!1),H()}}}async function ne(){await C(),H()}let X=d()===`supabase`,Z=!!(t.supabaseUrl&&t.supabaseKey),Q=m(),$=!Z&&!X?{text:e.sbLocal,cls:`bg-navy/5 text-muted ring-1 ring-navy/10`}:!Z&&Q?{text:e.sbBuiltIn,cls:`bg-teal/15 text-tealdark ring-1 ring-teal/40`}:t.supabaseLastTest===`ok`?{text:e.sbConnected,cls:`bg-teal/15 text-tealdark ring-1 ring-teal/40`}:t.supabaseLastTest===`fail`?{text:e.sbTestFailedBadge,cls:`bg-red-50 text-red-700 ring-1 ring-red-200`}:{text:e.sbKeysSaved,cls:`bg-amber-50 text-amber-800 ring-1 ring-amber-300/60`};return(0,P.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,P.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,P.jsxs)(`div`,{children:[(0,P.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.sbTitle}),(0,P.jsx)(`p`,{className:`text-xs text-muted`,children:e.sbNote})]}),(0,P.jsx)(`span`,{className:`inline-flex min-h-[32px] items-center rounded-full px-3 py-1 text-xs font-bold ${$.cls}`,children:$.text})]}),(0,P.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[(0,P.jsx)(E,{label:e.sbUrl,children:(0,P.jsx)(`input`,{type:`text`,value:i,onChange:e=>h(e.target.value.trim()),className:D,placeholder:`Account address from project settings`,autoComplete:`off`})}),(0,P.jsx)(E,{label:e.sbKey,children:(0,P.jsx)(`input`,{type:`password`,value:_,onChange:e=>v(e.target.value.trim()),className:D,placeholder:`Public connection key`,autoComplete:`off`})})]}),(0,P.jsx)(`p`,{className:`mt-2 text-xs text-muted`,children:e.sbKeyHint}),Q&&!Z&&(0,P.jsx)(`p`,{className:`mt-2 rounded-lg bg-teal/10 px-3 py-2 text-xs font-medium text-tealdark`,children:e.sbBuiltInNote}),(0,P.jsxs)(`div`,{className:`mt-3 flex flex-wrap gap-2`,children:[(0,P.jsx)(`button`,{type:`button`,onClick:W,className:`min-h-[44px] rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-ivory`,children:S?e.sbSaved:e.sbSave}),(0,P.jsx)(`button`,{type:`button`,onClick:G,disabled:y===`testing`,className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy disabled:opacity-60`,children:y===`testing`?e.sbTesting:e.sbTest}),(0,P.jsx)(`button`,{type:`button`,onClick:()=>J(M,`schema`),className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:K===`schema`?`Copied ✓`:e.sbCopySql}),(0,P.jsx)(`button`,{type:`button`,onClick:()=>Y(M,`supabase-schema.sql`),className:`inline-flex min-h-[44px] items-center rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbDownloadSql}),(0,P.jsx)(`button`,{type:`button`,onClick:()=>J(N,`catchup`),className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:K===`catchup`?`Copied ✓`:e.sbCopyCatchup}),(0,P.jsx)(`button`,{type:`button`,onClick:()=>Y(N,`supabase-schema-catchup.sql`),className:`inline-flex min-h-[44px] items-center rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbDownloadCatchup})]}),y&&y!==`testing`&&(0,P.jsx)(`p`,{className:`mt-3 text-sm font-medium ${y.ok?`text-tealdark`:`text-red-700`}`,children:y.msg}),(0,P.jsx)(`p`,{className:`mt-3 text-xs leading-relaxed text-muted`,children:e.sbSteps}),(0,P.jsx)(`p`,{className:`mt-2 text-xs leading-relaxed text-muted`,children:e.sbDeviceNote}),(X||I.pending>0||I.lastError)&&(0,P.jsxs)(`div`,{className:`mt-4 border-t border-navy/10 pt-3`,children:[(0,P.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,P.jsx)(`button`,{type:`button`,onClick:te,disabled:O,className:`min-h-[44px] rounded-full bg-gold px-5 py-2.5 text-sm font-bold text-navydeep disabled:opacity-60`,children:O?e.sbMigrating:e.sbMigrate}),I.pending>0&&(0,P.jsx)(`button`,{type:`button`,onClick:ne,className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbRetry}),(0,P.jsxs)(`span`,{className:`text-sm text-muted`,children:[e.sbPending,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.pending})]}),I.deferred>0&&(0,P.jsxs)(`span`,{className:`text-sm text-muted`,children:[e.sbDeferred,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.deferred})]})]}),A&&(0,P.jsx)(`p`,{className:`mt-2 text-sm font-medium text-tealdark`,children:A}),I.lastError&&(0,P.jsx)(`p`,{className:`mt-1 text-xs text-red-700`,children:I.lastError}),I.lastDrift&&(0,P.jsx)(`p`,{className:`mt-1 text-xs text-amber-700`,children:I.lastDrift})]}),(0,P.jsxs)(`div`,{className:`mt-4 border-t border-navy/10 pt-3`,children:[(0,P.jsx)(`p`,{className:`text-xs font-bold uppercase tracking-wide text-navy`,children:e.sbDiagTitle}),(0,P.jsxs)(`dl`,{className:`mt-2 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2`,children:[(0,P.jsxs)(`div`,{children:[e.sbDiagBuild,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:ee})]}),(0,P.jsxs)(`div`,{children:[e.sbDiagSw,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:B||`…`})]}),(0,P.jsxs)(`div`,{children:[e.sbDiagMode,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.mode===`supabase`?e.sbConnected:e.sbLocal})]}),(0,P.jsxs)(`div`,{children:[e.sbDiagLastDrain,`:`,` `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.lastDrainAt?`${new Date(I.lastDrainAt).toLocaleString()} · ${I.lastDrainSent} ${e.sbDiagSent} · ${I.lastDrainRemaining} ${e.sbDiagLeft}`:e.sbDiagNever})]}),(0,P.jsxs)(`div`,{children:[e.sbDiagLastOk,`:`,` `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.lastOkAt?new Date(I.lastOkAt).toLocaleString():e.sbDiagNever})]}),(0,P.jsxs)(`div`,{children:[e.sbPending,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.pending}),` · `,e.sbDiagDeferredTag,`: `,(0,P.jsx)(`strong`,{className:`text-navy`,children:I.deferred})]})]}),(0,P.jsxs)(`p`,{className:`mt-2 text-xs font-semibold text-navy`,children:[e.sbDiagEntries,` (`,R.length,`)`]}),R.length===0?(0,P.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.sbDiagNoEntries}):(0,P.jsx)(`ul`,{className:`mt-1 max-h-48 space-y-1 overflow-y-auto text-xs text-muted`,children:R.map(t=>(0,P.jsxs)(`li`,{className:`rounded-lg bg-white/70 px-2 py-1 ring-1 ring-navy/5`,children:[(0,P.jsx)(`strong`,{className:`text-navy`,children:t.entity}),` · `,t.op,` · `,t.id,` · `,t.tries,` `,e.sbDiagTries,t.deferred?` · ${e.sbDiagDeferredTag}`:``,t.lastError?(0,P.jsx)(`span`,{className:`block text-red-700`,children:t.lastError}):null]},`${t.entity}:${t.id}`))})]})]})}function I({on:e,onChange:t,label:n}){return(0,P.jsx)(`button`,{type:`button`,role:`switch`,"aria-checked":e,"aria-label":n,onClick:()=>t(!e),className:`relative h-11 w-14 shrink-0 rounded-full transition-colors ${e?`bg-tealdark`:`bg-navy/20`}`,children:(0,P.jsx)(`span`,{className:`absolute top-2.5 h-6 w-6 rounded-full bg-white shadow transition-all ${e?`left-7`:`left-1`}`})})}function L({text:e,tone:t}){return(0,P.jsx)(`span`,{className:`inline-flex min-h-[32px] items-center rounded-full px-3 py-1 text-xs font-bold ${t===`ok`?`bg-teal/15 text-tealdark ring-1 ring-teal/40`:t===`warn`?`bg-amber-50 text-amber-800 ring-1 ring-amber-300/60`:t===`bad`?`bg-red-50 text-red-700 ring-1 ring-red-200`:`bg-navy/5 text-muted ring-1 ring-navy/10`}`,children:e})}function R(){let{t:e}=a(),[t,n]=(0,j.useState)(()=>c()),[i,o]=(0,j.useState)(()=>x()),[s,l]=(0,j.useState)(!1),[u,p]=(0,j.useState)(``),m=()=>{n(c()),o(x())};(0,j.useEffect)(()=>{let e=()=>m();return window.addEventListener(f,e),()=>window.removeEventListener(f,e)},[]);async function h(){l(!0);try{await C(),await v().catch(()=>{})}catch{}finally{l(!1),m(),p(d()===`supabase`?r(e.sySyncDoneResult,{n:x().length}):e.sySyncLocalResult)}}let g=t=>t?new Date(t).toLocaleString(`en-IN`,{timeZone:`Asia/Kolkata`,day:`numeric`,month:`short`,hour:`numeric`,minute:`2-digit`}):e.syNever,_=[{label:e.syRowBookings,state:e.syRowBookingsState,live:d()===`supabase`&&S().signedIn},{label:e.syRowPatients,state:e.syRowPatientsState,live:!1},{label:e.syRowPortal,state:e.syRowPortalState,live:!1},{label:e.syRowSettings,state:e.syRowSettingsState,live:!1}];return(0,P.jsxs)(k,{title:e.syTitle,children:[(0,P.jsx)(`p`,{className:`text-sm text-muted`,children:e.syNote}),(0,P.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5`,children:_.map(t=>(0,P.jsxs)(`li`,{className:`flex min-h-[48px] flex-wrap items-center justify-between gap-2 py-2`,children:[(0,P.jsxs)(`span`,{className:`min-w-0`,children:[(0,P.jsx)(`span`,{className:`block text-sm font-semibold text-navy`,children:t.label}),(0,P.jsx)(`span`,{className:`block text-xs text-muted`,children:t.state})]}),(0,P.jsx)(L,{text:t.live?e.syLiveNow:e.syPhaseB,tone:t.live?`ok`:`warn`})]},t.label))}),(0,P.jsxs)(`dl`,{className:`mt-3 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-3`,children:[(0,P.jsxs)(`div`,{children:[(0,P.jsxs)(`dt`,{className:`inline`,children:[e.syLastOk,`: `]}),(0,P.jsx)(`dd`,{className:`inline`,children:(0,P.jsx)(`strong`,{className:`text-navy`,children:g(t.lastOkAt)})})]}),(0,P.jsxs)(`div`,{children:[(0,P.jsxs)(`dt`,{className:`inline`,children:[e.syLastDrain,`: `]}),(0,P.jsx)(`dd`,{className:`inline`,children:(0,P.jsx)(`strong`,{className:`text-navy`,children:g(t.lastDrainAt)})})]}),(0,P.jsxs)(`div`,{children:[(0,P.jsxs)(`dt`,{className:`inline`,children:[e.syParked,`: `]}),(0,P.jsx)(`dd`,{className:`inline`,children:(0,P.jsx)(`strong`,{className:`text-navy`,children:i.length})})]})]}),t.lastError&&(0,P.jsx)(`p`,{className:`mt-2 text-xs text-red-700`,children:t.lastError}),(0,P.jsxs)(`div`,{className:`mt-3 flex flex-wrap items-center gap-3`,children:[(0,P.jsx)(O,{primary:!0,onClick:h,disabled:s,children:e.sySyncNow}),u&&(0,P.jsx)(`p`,{role:`status`,className:`text-xs font-semibold text-muted`,children:u})]})]})}function z(){let{t:e}=a(),t=_(),n=h(`booking`),r=t?{text:e.slSenderReady,tone:`ok`}:{text:e.slLogicLive,tone:`warn`},i=[{label:e.slGbp,pill:{text:e.slPending,tone:`warn`}},{label:e.slBooking,pill:n?{text:e.syLiveNow,tone:`ok`}:{text:e.igStatusOff,tone:`off`}},{label:e.slInstantReply,pill:r},{label:e.slReminders,pill:r},{label:e.slRescue,pill:r},{label:e.slReview,pill:r},{label:e.slReactivation,pill:r}];return(0,P.jsxs)(k,{title:e.slTitle,children:[(0,P.jsx)(`p`,{className:`text-sm text-muted`,children:e.slNote}),(0,P.jsx)(`ol`,{className:`mt-3 divide-y divide-navy/5`,children:i.map((e,t)=>(0,P.jsxs)(`li`,{className:`flex min-h-[48px] flex-wrap items-center justify-between gap-2 py-2`,children:[(0,P.jsxs)(`span`,{className:`flex min-w-0 items-center gap-2.5`,children:[(0,P.jsx)(`span`,{className:`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy/5 text-xs font-bold tabular-nums text-navy`,children:t+1}),(0,P.jsx)(`span`,{className:`text-sm font-semibold text-navy`,children:e.label})]}),(0,P.jsx)(L,{text:e.pill.text,tone:e.pill.tone})]},e.label))})]})}function B(){let{t:e}=a(),{settings:t,updateSettings:n}=o(),r=w(t),s=r===`ready`?{text:e.ntStatusReady,tone:`ok`}:r===`not_configured`?{text:e.ntStatusNotConfigured,tone:`warn`}:{text:e.ntStatusOff,tone:`off`},c=e=>n({...t,...e});return(0,P.jsxs)(k,{title:e.emTitle,children:[(0,P.jsxs)(`div`,{className:`flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between`,children:[(0,P.jsx)(`p`,{className:`min-w-0 flex-1 break-words text-sm text-muted`,children:e.emNote}),(0,P.jsxs)(`span`,{className:`flex items-center gap-2`,children:[(0,P.jsx)(L,{text:s.text,tone:s.tone}),(0,P.jsx)(I,{on:t.emailNotifyOn===!0,onChange:e=>c({emailNotifyOn:e}),label:e.emTitle})]})]}),(0,P.jsxs)(`p`,{className:`mt-2 text-xs text-muted`,children:[(0,P.jsxs)(`strong`,{className:`text-navy`,children:[e.igHowToConnect,`:`]}),` `,e.emSteps]}),t.emailNotifyOn===!0&&(0,P.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[(0,P.jsx)(E,{label:e.ntEmail,badge:i(t.doctorNotifyEmail)?e.ntExampleBadge:``,hint:e.ntEmailHint,children:(0,P.jsx)(`input`,{type:`email`,value:t.doctorNotifyEmail||``,onChange:e=>c({doctorNotifyEmail:e.target.value}),className:`w-full rounded-xl border border-navy/20 bg-white px-4 py-2.5 text-base text-ink shadow-[inset_0_1px_2px_rgba(11,36,64,0.04)] outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/40`,autoComplete:`off`})}),(0,P.jsx)(E,{label:e.ntFrom,children:(0,P.jsx)(`input`,{type:`email`,value:t.emailFrom||``,onChange:e=>c({emailFrom:e.target.value}),className:`w-full rounded-xl border border-navy/20 bg-white px-4 py-2.5 text-base text-ink shadow-[inset_0_1px_2px_rgba(11,36,64,0.04)] outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/40`,autoComplete:`off`})}),(0,P.jsx)(E,{label:e.ntProvider,hint:e.ntEdgeHint,children:(0,P.jsxs)(`select`,{value:t.emailProvider||``,onChange:e=>c({emailProvider:e.target.value}),className:`w-full rounded-xl border border-navy/20 bg-white px-4 py-2.5 text-base text-ink shadow-[inset_0_1px_2px_rgba(11,36,64,0.04)] outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/40`,children:[(0,P.jsx)(`option`,{value:``,children:e.ntProviderNone}),(0,P.jsx)(`option`,{value:`supabase-edge`,children:e.ntProviderEdge})]})})]})]})}function V(){let{t:e}=a(),t=[{label:e.seoIndexNow,state:e.seoIndexNowState,live:!0},{label:e.seoSitemap,state:e.seoSitemapState,live:!1},{label:e.seoRobots,state:e.seoRobotsState,live:!1},{label:e.seoLlms,state:e.seoLlmsState,live:!0}];return(0,P.jsxs)(k,{title:e.seoTitle,children:[(0,P.jsx)(`p`,{className:`text-sm text-muted`,children:e.seoNote}),(0,P.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5`,children:t.map(t=>(0,P.jsxs)(`li`,{className:`flex min-h-[48px] flex-wrap items-center justify-between gap-2 py-2`,children:[(0,P.jsxs)(`span`,{className:`min-w-0`,children:[(0,P.jsx)(`span`,{className:`block text-sm font-semibold text-navy`,children:t.label}),(0,P.jsx)(`span`,{className:`block text-xs text-muted`,children:t.state})]}),(0,P.jsx)(L,{text:t.live?e.syLiveNow:e.seoPending,tone:t.live?`ok`:`warn`})]},t.label))})]})}function H({def:e}){let{t}=a(),{settings:n,updateSettings:r}=o(),i=n.integrations||{},s=i[e.id]||{on:!1,fields:{},lastTest:``},[c,l]=(0,j.useState)(``);function u(t){let a=i[e.id]||{on:!1,fields:{},lastTest:``,lastTestAt:``};r({...n,integrations:{...i,[e.id]:{...a,...t}}})}function d(t,n){u({fields:{...(i[e.id]||{on:!1,fields:{},lastTest:``,lastTestAt:``}).fields,[t]:n},lastTest:``})}function f(){let n=y(e.id,s.fields);u({lastTest:n.ok?`ok`:`fail`,lastTestAt:new Date().toISOString()}),l(n.ok?t.igTestOkNote:t.igTestFailNote)}let p=s.on?s.lastTest===`ok`?{text:t.igStatusOk,tone:`ok`}:s.lastTest===`fail`?{text:t.igStatusFail,tone:`bad`}:{text:t.igStatusOnNoTest,tone:`warn`}:{text:t.igStatusOff,tone:`off`},m=e.id===`websiteDomain`&&typeof window<`u`?`${window.location.origin}${window.location.pathname}`:``;return(0,P.jsxs)(k,{title:t[e.labelKey]||e.id,children:[(0,P.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,P.jsx)(L,{text:p.text,tone:p.tone}),(0,P.jsx)(I,{on:s.on===!0,onChange:e=>u({on:e}),label:t[e.labelKey]||e.id})]}),m&&(0,P.jsxs)(`p`,{className:`mt-2 text-xs text-muted`,children:[t.igCurrentUrl,`: `,(0,P.jsx)(`strong`,{className:`break-all text-navy`,children:m})]}),(0,P.jsxs)(`details`,{className:`mt-1`,children:[(0,P.jsx)(`summary`,{className:`flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-tealdark`,children:t.igHowToConnect}),(0,P.jsxs)(`p`,{className:`text-sm text-muted`,children:[(0,P.jsxs)(`strong`,{className:`text-navy`,children:[t.igWhenConnected,`:`]}),` `,t[e.noteKey]]}),e.stepsKey&&t[e.stepsKey]&&(0,P.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:t[e.stepsKey]})]}),e.id===`metaAds`&&(0,P.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:t.igAdsCampaignsSoon}),s.on&&(0,P.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[e.fields.map(e=>(0,P.jsx)(E,{label:t[e.labelKey]||e.key,children:(0,P.jsx)(`input`,{type:e.secret?`password`:`text`,value:s.fields?.[e.key]||``,onChange:t=>d(e.key,t.target.value),className:`w-full rounded-xl border border-navy/20 bg-white px-4 py-2.5 text-base text-ink shadow-[inset_0_1px_2px_rgba(11,36,64,0.04)] outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/40`,autoComplete:`off`})},e.key)),(0,P.jsx)(`div`,{className:`flex items-end`,children:(0,P.jsx)(O,{primary:!0,onClick:f,children:t.igTestBtn})})]}),c&&(0,P.jsx)(`p`,{className:`mt-2 text-xs font-medium text-tealdark`,children:c})]})}function U(){let{t:e}=a(),{settings:t}=o(),n=b.map(e=>t.integrations?.[e.id]).filter(e=>e?.on).length;return(0,P.jsxs)(`div`,{className:`space-y-3`,children:[(0,P.jsx)(A,{label:e.tabIntegrations,items:[[`ig-sync`,e.syTitle],[`ig-capture`,e.slTitle],[`ig-backend`,e.sbTitle],[`ig-email`,e.emTitle],[`ig-seo`,e.seoTitle]]}),(0,P.jsx)(`p`,{className:`text-sm text-muted`,children:e.igNote}),(0,P.jsxs)(`p`,{className:`rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-navy shadow-card ring-1 ring-navy/5`,children:[n,` / `,b.length,` `,e.igOnCount]}),(0,P.jsx)(`div`,{id:`ig-sync`,className:`scroll-mt-3`,children:(0,P.jsx)(R,{})}),(0,P.jsxs)(`details`,{id:`ig-capture`,className:`scroll-mt-3 rounded-2xl border border-navy/10 bg-white px-4 py-2 shadow-card`,children:[(0,P.jsx)(`summary`,{className:`flex min-h-[44px] cursor-pointer items-center text-base font-bold text-navy`,children:e.slTitle}),(0,P.jsx)(z,{})]}),(0,P.jsxs)(`details`,{id:`ig-backend`,className:`scroll-mt-3 rounded-2xl border border-navy/10 bg-white px-4 py-2 shadow-card`,children:[(0,P.jsx)(`summary`,{className:`flex min-h-[44px] cursor-pointer items-center text-base font-bold text-navy`,children:e.sbTitle}),(0,P.jsx)(F,{})]}),(0,P.jsxs)(`details`,{id:`ig-email`,className:`scroll-mt-3 rounded-2xl border border-navy/10 bg-white px-4 py-2 shadow-card`,children:[(0,P.jsx)(`summary`,{className:`flex min-h-[44px] cursor-pointer items-center text-base font-bold text-navy`,children:e.emTitle}),(0,P.jsx)(B,{})]}),(0,P.jsxs)(`details`,{id:`ig-seo`,className:`scroll-mt-3 rounded-2xl border border-navy/10 bg-white px-4 py-2 shadow-card`,children:[(0,P.jsx)(`summary`,{className:`flex min-h-[44px] cursor-pointer items-center text-base font-bold text-navy`,children:e.seoTitle}),(0,P.jsx)(V,{})]}),(0,P.jsx)(`div`,{id:`ig-services`,className:`scroll-mt-3 space-y-3`,children:b.map(e=>(0,P.jsx)(H,{def:e},e.id))})]})}export{U as default};