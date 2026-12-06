const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./index-Dat4aKnj.css"])))=>i.map(i=>d[i]);
import{r as e}from"./rolldown-runtime-BLXQ4ufn.js";import{i as t,t as n}from"./vendor-D0RUMPTR.js";import{At as r,D as i,E as a,F as o,K as s,M as c,Mt as l,P as u,R as d,S as f,St as p,_ as m,a as h,b as g,bt as _,d as v,dt as y,f as b,ft as x,g as ee,h as S,ht as C,i as w,it as T,j as E,k as D,kt as O,lt as k,m as A,mt as j,o as M,ot as te,p as N,pt as ne,q as re,r as ie,st as ae,t as P,tt as F,v as oe,vt as se,w as I,x as L,xt as ce,y as R,yt as le}from"./bookings-nOqGjkc-.js";import{A as z,B as ue,D as de,F as fe,I as pe,N as me,O as B,P as he,R as ge,c as _e,j as ve,l as ye,n as V,o as be,p as H,r as xe,s as Se,t as Ce,u as U,y as we}from"./index-BLRzgkkb.js";import{t as Te}from"./Seo-BSQi3qgq.js";import{caseAcceptance as Ee,n as De,onAppointmentCancelled as Oe,onAppointmentStatusChange as ke,queueMessage as Ae}from"./automation-DHf3VrU8.js";import{c as je,m as Me}from"./ops-CiCyum1j.js";import{_ as Ne,a as Pe,c as W,g as Fe,i as Ie,l as Le,n as Re,v as ze,y as Be}from"./shared-2I544N_b.js";import{s as Ve,t as He}from"./clinical-DyMm50Qx.js";import{n as Ue}from"./symptom-7hqT-bXl.js";var G=e(t(),1),We=`19ffef93d3ddbb8947dd3fd2de8ce0ba`,Ge=`https://deekshantsharma2004-wq.github.io/shivaaye-dental-site`;function Ke(e){return`https://api.indexnow.org/indexnow?url=${encodeURIComponent(String(e))}&key=${We}&keyLocation=${encodeURIComponent(`${Ge}/${We}.txt`)}`}function qe(e){return`${Ge}/#/blog/${String(e).replace(/[^a-z0-9-]/gi,``)}`}function Je(e){try{return typeof fetch==`function`&&(fetch(Ke(e),{method:`GET`,mode:`no-cors`}).catch(()=>{}),!0)}catch{return!1}}var Ye=`-- =====================================================================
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
`,Xe=`-- =====================================================================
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
alter table public.patients add column if not exists "dob" text;
alter table public.patients add column if not exists "anniversary" text;
alter table public.patients add column if not exists "schemes" jsonb not null default '[]'::jsonb;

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
`,K=n();function Ze(){let{t:e,lang:t}=z(),{treatments:n}=U(),r=Be(`care_cards`),i=Ve(r),[a,o]=(0,G.useState)(``),[s,l]=(0,G.useState)({textEn:``,textHi:``}),[u,d]=(0,G.useState)(``),f=e=>{d(e),setTimeout(()=>d(``),3e3)},p=t===`hi`;function m(e){let t=i.get(e)||{en:``,hi:``};o(e),l({textEn:t.en,textHi:t.hi})}function h(t){if(Ue(s.textEn)||Ue(s.textHi)){f(e.sgBannedMsg);return}let n=r.find(e=>e.treatmentSlug===t),i={treatmentSlug:t,textEn:s.textEn.trim(),textHi:s.textHi.trim()},a=n?_(`care_cards`,n.id,i):c(`care_cards`,i);a.saved?(o(``),f(ze(e,a))):f(e.osStorageFull)}return(0,K.jsxs)(Re,{title:e.ccTitle,children:[(0,K.jsx)(`p`,{className:`text-sm text-muted`,children:e.ccNote}),(0,K.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5 text-sm`,children:(n||[]).map(t=>{let n=i.get(t.slug)||{en:``,hi:``},c=!r.some(e=>e.treatmentSlug===t.slug);return(0,K.jsxs)(`li`,{className:`py-2.5`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-2`,children:[(0,K.jsxs)(`span`,{className:`font-semibold text-navy`,children:[p?t.hindiName:t.name,c&&(0,K.jsx)(`span`,{className:`ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-700`,children:e.exBadge})]}),(0,K.jsx)(Le,{onClick:()=>a===t.slug?o(``):m(t.slug),children:a===t.slug?e.osClose:e.osOpen})]}),(0,K.jsx)(`p`,{className:`mt-1 text-sm leading-relaxed text-muted`,children:p&&n.hi||n.en}),a===t.slug&&(0,K.jsxs)(`div`,{className:`mt-3 grid gap-3 rounded-xl bg-cream/60 p-3`,children:[(0,K.jsx)(Pe,{label:e.sgAEn,children:(0,K.jsx)(`textarea`,{rows:3,className:`w-full rounded-xl border border-navy/15 bg-ivory px-4 py-3 text-base text-ink outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/50`,value:s.textEn,onChange:e=>l({...s,textEn:e.target.value})})}),(0,K.jsx)(Pe,{label:e.sgAHi,children:(0,K.jsx)(`textarea`,{rows:3,className:`w-full rounded-xl border border-navy/15 bg-ivory px-4 py-3 text-base text-ink outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/50`,value:s.textHi,onChange:e=>l({...s,textHi:e.target.value})})}),(0,K.jsx)(`div`,{children:(0,K.jsx)(Le,{primary:!0,onClick:()=>h(t.slug),children:e.ccSave})})]})]},t.slug)})}),u&&(0,K.jsx)(`div`,{role:`status`,className:`toast-in fixed bottom-safe-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-ivory shadow-lift`,children:u})]})}function Qe(){let{t:e}=z(),t=Be(`rx_interactions`),[n,r]=(0,G.useState)({a:``,b:``,note:``}),[i,a]=(0,G.useState)(``),o=e=>{a(e),setTimeout(()=>a(``),3e3)};function s(t){if(t.preventDefault(),!n.a.trim()||!n.b.trim())return;let i=c(`rx_interactions`,{a:n.a.trim().toLowerCase(),b:n.b.trim().toLowerCase(),note:n.note.trim()});i.saved?(r({a:``,b:``,note:``}),o(ze(e,i))):o(e.osStorageFull)}return(0,K.jsxs)(Re,{title:e.rxWarnInteraction,children:[t.length===0&&(0,K.jsxs)(`p`,{className:`text-sm text-muted`,children:[(0,K.jsx)(`span`,{className:`mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-700`,children:e.exBadge}),He.map(e=>`${e.a} + ${e.b}`).join(` · `),(0,K.jsx)(`span`,{className:`block text-xs font-semibold text-amber-700`,children:e.exNote})]}),(0,K.jsx)(`ul`,{className:`mt-2 divide-y divide-navy/5 text-sm`,children:t.map(t=>(0,K.jsxs)(`li`,{className:`flex flex-wrap items-center justify-between gap-2 py-2`,children:[(0,K.jsxs)(`span`,{children:[(0,K.jsxs)(`span`,{className:`font-semibold text-navy`,children:[t.a,` + `,t.b]}),t.note?(0,K.jsxs)(`span`,{className:`text-muted`,children:[` — `,t.note]}):null]}),(0,K.jsx)(Ie,{entity:`rx_interactions`,id:t.id,t:e,onDone:t=>o(ze(e,t))})]},t.id))}),(0,K.jsxs)(`form`,{onSubmit:s,className:`mt-3 grid gap-2 sm:grid-cols-3`,children:[(0,K.jsx)(Pe,{label:`A`,children:(0,K.jsx)(`input`,{className:Fe,value:n.a,onChange:e=>r({...n,a:e.target.value}),placeholder:`metronidazole`})}),(0,K.jsx)(Pe,{label:`B`,children:(0,K.jsx)(`input`,{className:Fe,value:n.b,onChange:e=>r({...n,b:e.target.value}),placeholder:`warfarin`})}),(0,K.jsx)(Pe,{label:e.osNotes,children:(0,K.jsx)(`input`,{className:Fe,value:n.note,onChange:e=>r({...n,note:e.target.value})})}),(0,K.jsx)(`div`,{children:(0,K.jsx)(Le,{primary:!0,type:`submit`,children:e.osAddItem})})]}),i&&(0,K.jsx)(`div`,{role:`status`,className:`toast-in fixed bottom-safe-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-ivory shadow-lift`,children:i})]})}function $e({on:e,onChange:t,label:n}){return(0,K.jsx)(`button`,{type:`button`,role:`switch`,"aria-checked":e,"aria-label":n,onClick:()=>t(!e),className:`relative h-11 w-14 shrink-0 rounded-full transition-colors ${e?`bg-tealdark`:`bg-navy/20`}`,children:(0,K.jsx)(`span`,{className:`absolute top-2.5 h-6 w-6 rounded-full bg-white shadow transition-all ${e?`left-7`:`left-1`}`})})}function et(){let{t:e}=z(),{settings:t,updateSettings:n}=U(),[r,a]=(0,G.useState)(!1),o=t.features||{};function s(e,r){if(u()!==`admin`){i(`role_refused`,`settings`,e,`feature toggle refused for role ${u()||`none`}`);return}let s=e===`booking`?{bookingOn:r}:{};n({...t,...s,features:{...o,[e]:r}}),i(`feature_toggle`,`settings`,e,r?`ON`:`OFF`),a(!0),setTimeout(()=>a(!1),2500)}let c=[{key:`patient`,title:e.ftGroupPatient},{key:`admin`,title:e.ftGroupAdmin}];return(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.ftTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.ftNote}),r&&(0,K.jsx)(`p`,{className:`mt-2 text-xs font-semibold text-tealdark`,children:e.ftSavedNote}),c.map(t=>(0,K.jsxs)(`div`,{className:`mt-4`,children:[(0,K.jsx)(`p`,{className:`text-xs font-bold uppercase tracking-wide text-muted`,children:t.title}),(0,K.jsx)(`div`,{className:`mt-2 divide-y divide-navy/5`,children:O.filter(e=>e.group===t.key&&e.id!==`booking`).map(t=>(0,K.jsxs)(`div`,{className:`flex min-h-[48px] items-center justify-between gap-3 py-1.5`,children:[(0,K.jsxs)(`span`,{className:`text-sm text-navy`,children:[e[t.labelKey]||t.id,t.needs&&o[t.needs]===!1&&(0,K.jsxs)(`span`,{className:`mt-0.5 block text-xs font-medium text-amber-700`,children:[e.ftNeeds,` `,e[O.find(e=>e.id===t.needs)?.labelKey]||t.needs]})]}),(0,K.jsxs)(`span`,{className:`flex items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`text-xs font-semibold text-muted`,children:o[t.id]===!1?e.ftOff:e.ftOn}),(0,K.jsx)($e,{on:o[t.id]!==!1,onChange:e=>s(t.id,e),label:e[t.labelKey]||t.id})]})]},t.id))})]},t.key))]})}function tt(){let{t:e}=z(),{settings:t,updateSettings:n}=U(),i=t.integrations||{},[a,o]=(0,G.useState)({});function s(e,r){let a=i[e]||{on:!1,fields:{},lastTest:``,lastTestAt:``};n({...t,integrations:{...i,[e]:{...a,...r}}})}function c(e,t,n){s(e,{fields:{...(i[e]||{on:!1,fields:{},lastTest:``,lastTestAt:``}).fields,[t]:n},lastTest:``})}function u(t){let n=i[t]||{fields:{}},r=l(t,n.fields);s(t,{lastTest:r.ok?`ok`:`fail`,lastTestAt:new Date().toISOString()}),o(n=>({...n,[t]:r.ok?e.igTestOkNote:e.igTestFailNote}))}function d(t){return t?.on?t.lastTest===`ok`?e.igStatusOk:t.lastTest===`fail`?e.igStatusFail:e.igStatusOnNoTest:e.igStatusOff}return(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.igTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.igNote}),(0,K.jsx)(`div`,{className:`mt-3 space-y-4`,children:r.map(t=>{let n=i[t.id]||{on:!1,fields:{},lastTest:``};return(0,K.jsxs)(`div`,{className:`rounded-lg bg-white/70 px-3 py-3 ring-1 ring-navy/5`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e[t.labelKey]||t.id}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:d(n)})]}),(0,K.jsx)($e,{on:n.on===!0,onChange:e=>s(t.id,{on:e}),label:e[t.labelKey]||t.id})]}),(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e[t.noteKey]}),n.on&&(0,K.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[t.fields.map(r=>(0,K.jsx)(Pe,{label:e[r.labelKey]||r.key,children:(0,K.jsx)(`input`,{type:r.secret?`password`:`text`,value:n.fields?.[r.key]||``,onChange:e=>c(t.id,r.key,e.target.value),className:`w-full rounded-xl border border-navy/15 bg-ivory px-4 py-3 text-base text-ink outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/50`,autoComplete:`off`})},r.key)),(0,K.jsx)(`div`,{className:`flex items-end`,children:(0,K.jsx)(Le,{primary:!0,onClick:()=>u(t.id),children:e.igTestBtn})})]}),a[t.id]&&(0,K.jsx)(`p`,{className:`mt-2 text-xs font-medium text-tealdark`,children:a[t.id]})]},t.id)})})]})}function q(e,t){return(0,G.lazy)(()=>e().catch(e=>{try{let e=`shivaaye_chunk_retry_${t}`;if(!sessionStorage.getItem(e))return sessionStorage.setItem(e,`1`),window.location.reload(),new Promise(()=>{})}catch{}throw e}))}var nt=q(()=>L(()=>import(`./DashboardTab-C6uG9N_x.js`),__vite__mapDeps([0]),import.meta.url),`DashboardTab`),rt=q(()=>L(()=>import(`./PatientsTab-BJNdMZW5.js`).then(e=>e.t),__vite__mapDeps([0]),import.meta.url),`PatientsTab`),it=q(()=>L(()=>import(`./BillingTab-Yr5VZcGg.js`),__vite__mapDeps([0]),import.meta.url),`BillingTab`),at=q(()=>L(()=>import(`./LabTab-urWXV_G-.js`),__vite__mapDeps([0]),import.meta.url),`LabTab`),ot=q(()=>L(()=>import(`./MoneyTab-Cbxcm2WV.js`),__vite__mapDeps([0]),import.meta.url),`MoneyTab`),st=q(()=>L(()=>import(`./AutomationTab-DrFIXo0D.js`),__vite__mapDeps([0]),import.meta.url),`AutomationTab`),ct=q(()=>L(()=>import(`./AuditTab-DJnTpbTD.js`),__vite__mapDeps([0]),import.meta.url),`AuditTab`),lt=q(()=>L(()=>import(`./CalendarTab-guBuMY-O.js`),__vite__mapDeps([0]),import.meta.url),`CalendarTab`),ut=q(()=>L(()=>import(`./InventoryTab-DOkmkUGy.js`),__vite__mapDeps([0]),import.meta.url),`InventoryTab`),dt=q(()=>L(()=>import(`./SterilizationTab-2l63SWXf.js`),__vite__mapDeps([0]),import.meta.url),`SterilizationTab`),ft=q(()=>L(()=>import(`./GbpTab-DdyEchoF.js`),__vite__mapDeps([0]),import.meta.url),`GbpTab`),pt=q(()=>L(()=>import(`./BotTab-BBy6la2-.js`),__vite__mapDeps([0]),import.meta.url),`BotTab`),mt=q(()=>L(()=>import(`./LicencesTab-202kHZPG.js`),__vite__mapDeps([0]),import.meta.url),`LicencesTab`),ht=q(()=>L(()=>import(`./GrowthTab-CywtMncJ.js`),__vite__mapDeps([0]),import.meta.url),`GrowthTab`),gt=q(()=>L(()=>import(`./SocialTab-Da0p86ty.js`),__vite__mapDeps([0]),import.meta.url),`SocialTab`),_t=q(()=>L(()=>import(`./OpsTab-CnIf0eKo.js`),__vite__mapDeps([0]),import.meta.url),`OpsTab`),vt=q(()=>L(()=>import(`./StaffTab-C9WNPQBq.js`),__vite__mapDeps([0]),import.meta.url),`StaffTab`),yt=q(()=>L(()=>import(`./MembershipTab-CCNBAE35.js`),__vite__mapDeps([0]),import.meta.url),`MembershipTab`),bt=q(()=>L(()=>import(`./EmiTab-B5QMTUZ_.js`),__vite__mapDeps([0]),import.meta.url),`EmiTab`),xt=q(()=>L(()=>import(`./AlignerTab-BNMByU7w.js`),__vite__mapDeps([0]),import.meta.url),`AlignerTab`),St=q(()=>L(()=>import(`./TeleconsultTab-BXcTVKOq.js`),__vite__mapDeps([0]),import.meta.url),`TeleconsultTab`),Ct=q(()=>L(()=>import(`./InboxTab-BWKGzOFc.js`),__vite__mapDeps([0]),import.meta.url),`InboxTab`),wt=q(()=>L(()=>import(`./EducationTab-CZ9XFkni.js`),__vite__mapDeps([0]),import.meta.url),`EducationTab`),Tt=q(()=>L(()=>import(`./ComplianceTab-C5LlLUAZ.js`),__vite__mapDeps([0]),import.meta.url),`ComplianceTab`),Et=`admin123`,Dt=[`Pending`,`Confirmed`,`Done`,`Cancelled`,`NoShow`],Ot=`Today.Calendar.Bookings.Patients.Billing.EMI.Membership.Lab.Aligner.Inventory.Sterilisation.Licences.Money.Automation.Bot.Inbox.Teleconsult.Google Profile.Growth.Social.Education.Operations.Staff.Treatments.Blog.Compliance.Settings.Stats.Analytics.Audit`.split(`.`),kt=Object.fromEntries(O.filter(e=>e.tab).map(e=>[e.tab,e.id]));kt.EMI=`emi`,kt.Membership=`membership`,kt.Aligner=`aligner`,kt.Teleconsult=`teleconsult`,kt.Education=`education`,kt.Blog=`blog`;var J={Today:`osToday`,Patients:`osPatients`,Billing:`osBilling`,Lab:`osLab`,Money:`osMoney`,Automation:`osAuto`,Audit:`osAudit`,Analytics:`anTab`,Calendar:`calTab`,Inventory:`invTab`,Sterilisation:`sterTab`,"Google Profile":`gbpTab`,Bot:`botTab`,Licences:`licTab`,Bookings:`tabBookings`,Treatments:`tabTreatments`,Blog:`tabBlog`,Settings:`tabSettings`,Stats:`tabStats`,Growth:`tabGrowth`,Social:`tabSocial`,Operations:`tabOps`,Staff:`tabStaff`,EMI:`emiTab`,Membership:`mbTab`,Aligner:`alTab`,Teleconsult:`tcTab`,Inbox:`inTab`,Education:`edTab`,Compliance:`cpTab`},At=[{labelKey:`grpTodaySchedule`,tabs:[`Today`,`Calendar`,`Bookings`]},{labelKey:`grpPatientsTreatment`,tabs:[`Patients`,`Treatments`,`Lab`,`Aligner`,`Teleconsult`]},{labelKey:`grpMoney`,tabs:[`Billing`,`EMI`,`Membership`,`Money`]},{labelKey:`grpMessagesGrowth`,tabs:[`Inbox`,`Bot`,`Automation`,`Google Profile`,`Growth`,`Social`,`Blog`,`Education`]},{labelKey:`grpClinicRunning`,tabs:[`Inventory`,`Sterilisation`,`Licences`,`Operations`,`Staff`]},{labelKey:`grpReports`,tabs:[`Stats`,`Analytics`,`Audit`]},{labelKey:`grpSettings`,tabs:[`Settings`,`Compliance`]}],jt={Today:`To`,Calendar:`Ca`,Bookings:`Bk`,Patients:`Pa`,Treatments:`Tr`,Lab:`La`,Aligner:`Al`,Teleconsult:`Tc`,Billing:`Bi`,EMI:`Em`,Membership:`Mb`,Money:`Mo`,Inbox:`In`,Bot:`Bt`,Automation:`Au`,"Google Profile":`Gp`,Growth:`Gr`,Social:`So`,Blog:`Bl`,Education:`Ed`,Inventory:`Iv`,Sterilisation:`St`,Licences:`Li`,Operations:`Op`,Staff:`Sf`,Stats:`Sa`,Analytics:`An`,Audit:`Ad`,Settings:`Se`,Compliance:`Cp`},Mt=[`admin`,`doctor`,`reception`],Nt={admin:Ot,doctor:[`Today`,`Calendar`,`Bookings`,`Patients`,`Billing`,`EMI`,`Membership`,`Lab`,`Aligner`,`Inventory`,`Sterilisation`,`Licences`,`Automation`,`Bot`,`Inbox`,`Teleconsult`,`Google Profile`,`Growth`,`Social`,`Education`,`Operations`,`Compliance`,`Stats`,`Analytics`],reception:[`Today`,`Calendar`,`Bookings`,`Patients`,`Billing`,`EMI`,`Membership`,`Lab`,`Aligner`,`Inventory`,`Sterilisation`,`Automation`,`Bot`,`Inbox`,`Growth`,`Operations`,`Stats`]},Pt=`painless.pain-free.best.guaranteed.guarantee.discount.offer.free.100%.cheapest.#1.testimonial.before-after.before/after.top.leading.number one.world-class.world class.बिना दर्द.मुफ़त.सबसे अच्छा.सबसे सस्ता.गारंटी.छूट.ऑफ़र.ऑफर`.split(`.`);function Ft(e){let t=String(e||``).toLowerCase();for(let e of Pt){let n=e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`);if(RegExp(`(^|[^a-z0-9])${n}([^a-z0-9]|$)`).test(t))return e}return null}function It(e){return`This text contains a word we cannot publish: "${e}". Please remove it and save again.`}function Lt(e){let t=String(e||``).replace(/\D/g,``);return t.length===12&&t.startsWith(`91`)&&(t=t.slice(2)),t.length===11&&t.startsWith(`0`)&&(t=t.slice(1)),/^[6-9]\d{9}$/.test(t)?t:null}function Y(e){try{return sessionStorage.getItem(e)}catch{return null}}function X(e,t){try{sessionStorage.setItem(e,t)}catch{}}function Rt(e){try{sessionStorage.removeItem(e)}catch{}}function zt(e){let t=String(e?.date||``).split(`-`).map(Number);return t.length===3&&!t.some(e=>Number.isNaN(e))?new Date(Date.UTC(t[0],t[1]-1,t[2],12,0,0)).toLocaleDateString(`en-IN`,{weekday:`short`,day:`numeric`,month:`short`,timeZone:`UTC`}):e?.dateLabel||``}function Bt({on:e,onChange:t,label:n}){return(0,K.jsx)(`button`,{type:`button`,role:`switch`,"aria-checked":e,"aria-label":n,onClick:()=>t(!e),className:`relative h-11 w-14 shrink-0 rounded-full transition-colors ${e?`bg-tealdark`:`bg-navy/20`}`,children:(0,K.jsx)(`span`,{className:`absolute top-2.5 h-6 w-6 rounded-full bg-white shadow transition-all ${e?`left-7`:`left-1`}`})})}function Vt({text:e}){return e?(0,K.jsx)(`div`,{role:`status`,className:`toast-in fixed bottom-safe-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-ivory shadow-lift`,children:e}):null}function Z({label:e,children:t,hint:n,badge:r}){let i=`f-${(0,G.useId)().replace(/[^a-zA-Z0-9]/g,``)}`,a=n?`${i}-hint`:void 0,o=G.Children.count(t)===1?G.Children.only(t):null,s=o&&(0,G.isValidElement)(o)?(0,G.cloneElement)(o,{id:o.props.id||i,"aria-describedby":o.props[`aria-describedby`]||a}):t;return(0,K.jsxs)(`div`,{children:[(0,K.jsxs)(`label`,{htmlFor:i,className:`mb-1 flex items-center gap-2 text-xs font-semibold text-muted`,children:[e,r&&(0,K.jsx)(`span`,{className:`rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-800`,children:r})]}),s,n&&(0,K.jsx)(`p`,{id:a,className:`mt-1 text-xs text-muted`,children:n})]})}var Q=`w-full rounded-xl border border-navy/15 bg-ivory px-4 py-3 text-base text-ink outline-none transition-colors focus:border-tealdark focus:ring-2 focus:ring-tealdark/50`;function Ht(){let{t:e,lang:t}=z(),{clinic:n,treatments:r,settings:i}=U(),[a,o]=(0,G.useState)(()=>N()),[s,c]=(0,G.useState)(`All`),[l,u]=(0,G.useState)(``),[d,f]=(0,G.useState)(null),[p,m]=(0,G.useState)(``),[_,v]=(0,G.useState)(!1),[y,x]=(0,G.useState)({name:``,mobile:``,age:``,treatmentSlugs:[],date:``,slot:``,chair:1});(0,G.useEffect)(()=>{try{let e=sessionStorage.getItem(`shivaaye_admin_prefill`);if(!e)return;sessionStorage.removeItem(`shivaaye_admin_prefill`);let t=JSON.parse(e);t&&typeof t.date==`string`&&typeof t.slot==`string`&&t.date>=b()&&(x(e=>({...e,date:t.date,slot:t.slot,chair:t.chair===2?2:1})),v(!0))}catch{}},[]);let[C,T]=(0,G.useState)(``),[E,D]=(0,G.useState)({date:``,slot:``,chair:1}),O=(0,G.useRef)(null);(0,G.useEffect)(()=>{let e=()=>o(N()),t=t=>{t.key&&t.key!==`shivaaye_bookings_v2`||e()};return window.addEventListener(P,e),window.addEventListener(`storage`,t),()=>{window.removeEventListener(P,e),window.removeEventListener(`storage`,t)}},[]);function k(e){m(e),clearTimeout(O.current),O.current=setTimeout(()=>m(``),2500)}let j=(0,G.useMemo)(()=>A(7),[]),te=(0,G.useMemo)(()=>{if(!y.date||j.some(e=>w(e)===y.date))return j;let e=y.date.split(`-`).map(Number);if(e.length!==3||e.some(Number.isNaN))return j;let t=new Date(Date.UTC(e[0],e[1]-1,e[2],12));return[...j,t].sort((e,t)=>w(e).localeCompare(w(t)))},[j,y.date]),ne=(0,G.useMemo)(()=>R(n.openHour,n.closeHour),[n.openHour,n.closeHour]),re=r.filter(e=>y.treatmentSlugs.includes(e.slug)),ae=re.reduce((e,t)=>e+(t.durationMins||30),0),se=e=>x(t=>({...t,treatmentSlugs:t.treatmentSlugs.includes(e)?t.treatmentSlugs.filter(t=>t!==e):[...t.treatmentSlugs,e]})),I=(0,G.useMemo)(()=>{let e={};for(let t of F(`patients`))e[t.id]=t;return e},[a]),L=e=>I[e.patientId]?.allergies||``,le=(0,G.useMemo)(()=>Object.values(I),[I]),ue=e=>De(e,le,a),de={All:a.length,Pending:a.filter(e=>e.status===`Pending`).length,Confirmed:a.filter(e=>e.status===`Confirmed`).length,Done:a.filter(e=>e.status===`Done`).length,Cancelled:a.filter(e=>e.status===`Cancelled`).length,NoShow:a.filter(e=>e.status===`NoShow`).length},fe=l.trim().toLowerCase(),pe=a.filter(e=>s!==`All`&&e.status!==s?!1:!fe||[e.name,e.mobile,e.treatment,e.id,e.date,zt(e)].join(` `).toLowerCase().includes(fe));function me(){let e=[`Booking ID`,`Name`,`Mobile`,`Age`,`Treatment`,`Date`,`Time`,`Chair`,`Status`,`Booked At`],t=e=>{let t=String(e??``),n=t.trimStart();return`"${(/^[=+\-@|]/.test(n)||/^[\t\r]/.test(t)?`'${t}`:t).replace(/"/g,`""`)}"`},n=pe.map(e=>[e.id,e.name,e.mobile,e.age||``,e.treatment,zt(e),e.slot,e.chair||1,e.status,e.createdAt].map(t).join(`,`)),r=new Blob([`﻿`+[e.map(t).join(`,`),...n].join(`\r
`)],{type:`text/csv;charset=utf-8`}),i=URL.createObjectURL(r),a=document.createElement(`a`);a.href=i,a.download=`shivaaye-bookings.csv`,document.body.appendChild(a),a.click(),a.remove(),URL.revokeObjectURL(i)}function he(t){t.preventDefault();let a=Lt(y.mobile);if(!a){k(e.osInvalidMobile);return}let s=y.treatmentSlugs.map(e=>r.find(t=>t.slug===e)||we.find(t=>t.slug===e)).filter(Boolean);if(s.length===0||!y.date||!y.slot)return;let c=s.reduce((e,t)=>e+(t.durationMins||30),0);if([`booked`,`break`].includes(oe(y.date,y.slot,N(),c,y.chair,``,n.closeHour,ie(i)))){k(e.osSlotBusy);return}let{saved:l}=ee({treatment:s.map(e=>e.name).join(` + `),treatments:s.map(e=>e.name),treatmentSlugs:s.map(e=>e.slug),treatmentSlug:s[0].slug,date:y.date,slot:y.slot,chair:y.chair,name:y.name.trim(),mobile:a,age:y.age.trim(),durationMins:c,source:`admin`});l?(o(N()),v(!1),x({name:``,mobile:``,age:``,treatmentSlugs:[],date:``,slot:``,chair:1}),k(e.osSaved)):k(e.osStorageFull)}function ge(e){T(e.id),D({date:e.date,slot:e.slot,chair:Number(e.chair)||1})}function _e(n){let r=S(n.id,{...E,breakWin:ie(i)});r.clash||r.error===`lunch_break`||r.error===`slot_past`||r.error===`slot_taken`?k(e.osSlotBusy):r.saved?(n.portalRequest&&(ce(n.id,{portalRequest:``,portalRequestAt:``}),Ae({patientId:n.patientId||``,mobile:n.mobile||``,template:`rescheduled`,lang:t,apptId:n.id,vars:{name:n.name||``,date:E.date,time:E.slot}})),o(N()),T(``),k(e.osSaved)):k(e.osStorageFull)}function ve(n){let r=g(n.id,`Cancelled`);o(r.list),r.saved?(ce(n.id,{portalRequest:``,portalRequestAt:``}),Oe(n,t),Ae({patientId:n.patientId||``,mobile:n.mobile||``,template:`cancelled`,lang:t,apptId:n.id,vars:{name:n.name||``,date:n.date,time:n.slot}}),k(e.osSaved)):k(e.osStorageFull)}function ye(n){ce(n.id,{portalRequest:``,portalRequestAt:``}).saved?(Ae({patientId:n.patientId||``,mobile:n.mobile||``,template:`confirm`,lang:t,apptId:n.id,vars:{name:n.name||``,date:n.date,time:n.slot}}),o(N()),k(e.osSaved)):k(e.osStorageFull)}function V(e,n){let r=e.status,i=g(e.id,n);o(i.list),i.saved?ke({...e,status:n},r,n,t):k(`Could not save — storage unavailable`)}return(0,K.jsxs)(`div`,{children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,K.jsx)(`div`,{className:`min-w-[220px] flex-1`,children:(0,K.jsx)(`input`,{type:`search`,value:l,onChange:e=>u(e.target.value),placeholder:e.admSearchBookingsPh,className:Q,"aria-label":e.admSearchBookings})}),(0,K.jsxs)(`button`,{type:`button`,onClick:()=>v(!_),className:`min-h-[48px] rounded-full bg-tealdark px-4 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-[1.02]`,children:[`+ `,e.osManualBooking]}),(0,K.jsx)(`button`,{type:`button`,onClick:me,className:`min-h-[48px] rounded-full bg-navy px-4 py-2.5 text-sm font-semibold text-ivory transition-transform hover:scale-[1.02]`,children:s===`All`&&!l.trim()?`Export CSV (all)`:`Export CSV (filtered)`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>o(N()),className:`min-h-[48px] rounded-full border border-navy/15 px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-navy hover:text-ivory`,children:`Refresh`})]}),_&&(0,K.jsxs)(`form`,{onSubmit:he,className:`mt-4 grid gap-3 rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy/5 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.osPatientName,children:(0,K.jsx)(`input`,{required:!0,className:Q,value:y.name,onChange:e=>x({...y,name:e.target.value})})}),(0,K.jsx)(Z,{label:e.osMobile,children:(0,K.jsx)(`input`,{required:!0,inputMode:`tel`,className:Q,value:y.mobile,onChange:e=>x({...y,mobile:e.target.value})})}),(0,K.jsxs)(Z,{label:e.osTreatment,hint:e.bkMultiNote,children:[(0,K.jsx)(`div`,{className:`grid grid-cols-2 gap-2`,role:`group`,"aria-label":e.osTreatment,children:r.map(e=>{let n=y.treatmentSlugs.includes(e.slug);return(0,K.jsxs)(`button`,{type:`button`,onClick:()=>se(e.slug),"aria-pressed":n,className:`min-h-[48px] rounded-xl px-3 py-2.5 text-sm font-semibold transition-all active:scale-[0.98] ${n?`bg-tealdark text-white shadow-card ring-2 ring-gold/70`:`bg-cream text-navy ring-1 ring-navy/10 hover:bg-teal/10`}`,children:[n&&(0,K.jsx)(`span`,{"aria-hidden":`true`,children:`✓ `}),t===`hi`?e.hindiName:e.name]},e.slug)})}),re.length>0&&(0,K.jsx)(`p`,{className:`mt-2 text-sm font-semibold text-tealdark`,children:B(e.bkTotalTime,{mins:ae})})]}),(0,K.jsx)(Z,{label:e.osAge,children:(0,K.jsx)(`input`,{className:Q,value:y.age,onChange:e=>x({...y,age:e.target.value})})}),(0,K.jsx)(Z,{label:e.osDate,children:(0,K.jsxs)(`select`,{required:!0,className:Q,value:y.date,onChange:e=>x({...y,date:e.target.value}),children:[(0,K.jsx)(`option`,{value:``,children:`—`}),te.map(e=>(0,K.jsx)(`option`,{value:w(e),children:M(e)},w(e)))]})}),(0,K.jsx)(Z,{label:e.osChair,children:(0,K.jsxs)(`div`,{className:`grid grid-cols-2 gap-2`,children:[(0,K.jsxs)(`select`,{required:!0,className:Q,value:y.slot,onChange:e=>x({...y,slot:e.target.value}),children:[(0,K.jsx)(`option`,{value:``,children:`—`}),ne.map(e=>(0,K.jsx)(`option`,{value:e,children:e},e))]}),(0,K.jsxs)(`select`,{className:Q,value:y.chair,onChange:e=>x({...y,chair:Number(e.target.value)}),children:[(0,K.jsxs)(`option`,{value:1,children:[e.osChair,` 1`]}),(0,K.jsxs)(`option`,{value:2,children:[e.osChair,` 2`]})]})]})}),(0,K.jsx)(`div`,{children:(0,K.jsx)(`button`,{type:`submit`,className:`min-h-[48px] rounded-full bg-navy px-5 py-2.5 text-sm font-bold text-ivory`,children:e.osAddBooking})})]}),(0,K.jsx)(`div`,{className:`mt-4 flex flex-wrap gap-2`,children:[`All`,...Dt].map(e=>(0,K.jsxs)(`button`,{type:`button`,onClick:()=>c(e),className:`min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold transition-all ${s===e?`bg-navy text-ivory`:`bg-white text-navy ring-1 ring-navy/10 hover:bg-cream`}`,children:[e,` (`,de[e],`)`]},e))}),pe.length===0?(0,K.jsxs)(`div`,{className:`mt-8 rounded-2xl bg-white p-10 text-center shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans text-xl font-bold text-navy`,children:e.admNoBookingsFound}),(0,K.jsx)(`p`,{className:`mt-2 text-sm text-muted`,children:a.length===0?e.admNoBookingsEmpty:e.admNoBookingsFilter}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>v(!0),className:`mt-4 inline-flex min-h-[44px] items-center px-2 py-2 text-sm font-semibold text-tealdark hover:underline`,children:e.osAddBooking})]}):(0,K.jsx)(`div`,{className:`mt-6 space-y-3`,children:pe.map(t=>(0,K.jsxs)(`div`,{className:`flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy/5 md:flex-row md:items-center`,children:[(0,K.jsxs)(`div`,{className:`flex-1`,children:[(0,K.jsxs)(`p`,{className:`font-semibold text-navy`,children:[t.name,` `,(0,K.jsxs)(`span`,{className:`text-xs font-medium text-muted`,children:[`· `,t.id]}),L(t)&&(0,K.jsxs)(`span`,{className:`ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700`,title:L(t),children:[`⚠ `,e.osAllergyWarn]}),(0,K.jsx)(W,{risk:ue(t),t:e}),t.portalRequest&&(0,K.jsx)(`span`,{className:`ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700`,children:t.portalRequest===`cancel`?e.osReqCancel:e.osReqReschedule})]}),(0,K.jsxs)(`p`,{className:`mt-1 text-sm text-muted`,children:[t.treatment,` · `,zt(t),` · `,t.slot,` · `,e.osChair,` `,t.chair||1]}),(0,K.jsxs)(`p`,{className:`text-sm text-muted`,children:[`Mobile: +91 `,t.mobile,t.age?` · Age: ${t.age}`:``,t.createdAt&&!Number.isNaN(new Date(t.createdAt).getTime())?(0,K.jsxs)(K.Fragment,{children:[` · Booked `,new Date(t.createdAt).toLocaleString(`en-IN`,{day:`numeric`,month:`short`,hour:`numeric`,minute:`2-digit`,timeZone:`Asia/Kolkata`})]}):` · Booked —`]}),C===t.id&&(0,K.jsxs)(`div`,{className:`mt-2 grid gap-2 rounded-xl bg-cream/70 p-3 sm:grid-cols-4`,children:[(0,K.jsx)(`select`,{className:Q,value:E.date,onChange:e=>D({...E,date:e.target.value}),children:j.map(e=>(0,K.jsx)(`option`,{value:w(e),children:M(e)},w(e)))}),(0,K.jsx)(`select`,{className:Q,value:E.slot,onChange:e=>D({...E,slot:e.target.value}),children:ne.map(e=>(0,K.jsx)(`option`,{value:e,children:e},e))}),(0,K.jsxs)(`select`,{className:Q,value:E.chair,onChange:e=>D({...E,chair:Number(e.target.value)}),children:[(0,K.jsxs)(`option`,{value:1,children:[e.osChair,` 1`]}),(0,K.jsxs)(`option`,{value:2,children:[e.osChair,` 2`]})]}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>_e(t),className:`min-h-[48px] rounded-full bg-navy px-4 py-2 text-sm font-bold text-ivory`,children:e.osSaveReschedule})]})]}),(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`rounded-full px-3 py-1 text-xs font-bold ${t.status===`Pending`?`bg-amber-100 text-amber-700`:t.status===`Confirmed`?`bg-teal/15 text-tealdark`:t.status===`Cancelled`||t.status===`NoShow`?`bg-red-100 text-red-700`:`bg-emerald-100 text-emerald-700`}`,children:t.status}),t.portalRequest===`cancel`&&(0,K.jsx)(`button`,{type:`button`,onClick:()=>ve(t),className:`min-h-[44px] rounded-full bg-tealdark px-3 py-1.5 text-xs font-bold text-white`,children:e.osApprove}),t.portalRequest===`reschedule`&&(0,K.jsx)(`button`,{type:`button`,onClick:()=>ge(t),className:`min-h-[44px] rounded-full bg-tealdark px-3 py-1.5 text-xs font-bold text-white`,children:e.osApprove}),t.portalRequest&&(0,K.jsx)(`button`,{type:`button`,onClick:()=>ye(t),className:`min-h-[44px] rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50`,children:e.osReject}),Dt.filter(e=>e!==t.status).map(e=>(0,K.jsxs)(`button`,{type:`button`,onClick:()=>V(t,e),className:`min-h-[44px] rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-navy hover:text-ivory`,children:[`Mark `,e]},e)),!t.portalRequest&&(0,K.jsx)(`button`,{type:`button`,onClick:()=>ge(t),className:`min-h-[44px] rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-navy hover:text-ivory`,children:e.osReschedule}),String(t.mobile||``).replace(/\D/g,``).slice(-10).length===10&&(0,K.jsx)(`a`,{href:`https://wa.me/91${String(t.mobile||``).replace(/\D/g,``).slice(-10)}?text=${encodeURIComponent(`Hello ${t.name}, this is Shivaaye Dental Hospital regarding your appointment (${t.treatment}, ${zt(t)}, ${t.slot}).`)}`,target:`_blank`,rel:`noreferrer`,className:`flex min-h-[44px] items-center rounded-full wa-dot bg-white ring-1 ring-navy/25 px-3 py-1.5 text-xs font-bold text-navy`,children:`WhatsApp Patient`}),d===t.id?(0,K.jsxs)(`span`,{className:`flex items-center gap-1.5`,children:[(0,K.jsx)(`span`,{className:`text-xs font-semibold text-red-600`,children:`Pakka delete?`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>{let e=h(t.id);o(e.list),f(null),k(e.saved?`Deleted`:`Could not save — storage unavailable`)},className:`min-h-[44px] rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white`,children:`Haan`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>f(null),className:`min-h-[44px] rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy`,children:`Nahi`})]}):(0,K.jsx)(`button`,{type:`button`,onClick:()=>f(t.id),className:`min-h-[44px] rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50`,children:`Delete`})]})]},t.id))}),(0,K.jsx)(`p`,{className:`mt-6 text-xs text-muted`,children:`Note: bookings are stored in this browser (localStorage) for the pitch/demo build. A shared backend will replace this before real launch so bookings from every device appear here.`}),(0,K.jsx)(Vt,{text:p})]})}function Ut(){let{t:e}=z(),{treatments:t,treatmentOverrides:n,updateTreatmentOverrides:r}=U(),[i,a]=(0,G.useState)(``),[o,s]=(0,G.useState)({}),[c,l]=(0,G.useState)({}),[u,d]=(0,G.useState)({}),[f,p]=(0,G.useState)({}),[m,h]=(0,G.useState)(``);(0,G.useEffect)(()=>{if(!i&&!m)return;let e=setTimeout(()=>{a(``),h(``)},2500);return()=>clearTimeout(e)},[i,m]);function g(e,t){let i={...n,[e]:{...n[e]||{},...t}};r(i)}function _(t){let r=u[t.slug]||{};if(r.min===void 0&&r.max===void 0)return;let i=n[t.slug]||{},a=r.min===void 0?i.feeMin||``:r.min,o=r.max===void 0?i.feeMax||``:r.max,s=Number(a)||0,c=Number(o)||0;s>0!=c>0||s>0&&c<=s?p(n=>({...n,[t.slug]:e.feeRangeErr})):(p(e=>({...e,[t.slug]:``})),g(t.slug,{feeMin:s>0?String(s):``,feeMax:c>0?String(c):``}),h(t.slug))}function v(e){let t=o[e.slug]===void 0?e.feeNote:o[e.slug],n=Ft(t);n?l(t=>({...t,[e.slug]:It(n)})):(l(t=>({...t,[e.slug]:``})),g(e.slug,{feeNote:t}),a(e.slug))}return(0,K.jsxs)(`div`,{className:`space-y-3`,children:[(0,K.jsx)(`p`,{className:`text-sm text-muted`,children:`Switch a treatment OFF to hide it from the website. The fee note appears on that treatment's page. Changes apply immediately.`}),t.map(t=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`font-semibold text-navy`,children:t.name}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:t.enabled?`Visible on website`:`Hidden from website`})]}),(0,K.jsx)(Bt,{on:t.enabled,onChange:e=>g(t.slug,{enabled:e}),label:t.name})]}),(0,K.jsx)(`div`,{className:`mt-3`,children:(0,K.jsxs)(Z,{label:e.admFeeNote,children:[(0,K.jsxs)(`div`,{className:`flex gap-2`,children:[(0,K.jsx)(`input`,{type:`text`,value:o[t.slug]===void 0?t.feeNote:o[t.slug],placeholder:e.admFeeNotePh,maxLength:200,className:Q,onChange:e=>{s(n=>({...n,[t.slug]:e.target.value})),a(``),l(e=>({...e,[t.slug]:``}))},id:`fee-${t.slug}`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>v(t),className:`min-h-[48px] shrink-0 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-ivory`,children:i===t.slug?`Saved ✓`:`Save`})]}),c[t.slug]&&(0,K.jsx)(`p`,{className:`mt-2 text-sm font-medium text-red-600`,children:c[t.slug]})]})}),(0,K.jsx)(`div`,{className:`mt-3`,children:(0,K.jsxs)(Z,{label:`${e.feeMin} / ${e.feeMax}`,badge:t.feeIsExample?e.exBadge:``,hint:t.feeIsExample?`${e.exNote}. ${e.feeRangeHint}`:e.feeRangeHint,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap gap-2`,children:[(0,K.jsx)(`input`,{type:`text`,inputMode:`numeric`,value:u[t.slug]?.min===void 0?t.feeMin||``:u[t.slug].min,placeholder:`e.g. 2000`,className:`${Q} max-w-[150px]`,onChange:e=>{d(n=>({...n,[t.slug]:{...n[t.slug]||{},min:e.target.value}})),h(``),p(e=>({...e,[t.slug]:``}))},id:`feemin-${t.slug}`,"aria-label":e.feeMin}),(0,K.jsx)(`input`,{type:`text`,inputMode:`numeric`,value:u[t.slug]?.max===void 0?t.feeMax||``:u[t.slug].max,placeholder:`e.g. 5000`,className:`${Q} max-w-[150px]`,onChange:e=>{d(n=>({...n,[t.slug]:{...n[t.slug]||{},max:e.target.value}})),h(``),p(e=>({...e,[t.slug]:``}))},id:`feemax-${t.slug}`,"aria-label":e.feeMax}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>_(t),className:`min-h-[48px] shrink-0 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-ivory`,children:m===t.slug?`Saved ✓`:e.feeRangeSave})]}),f[t.slug]&&(0,K.jsx)(`p`,{className:`mt-2 text-sm font-medium text-red-600`,children:f[t.slug]})]})})]},t.slug))]})}function Wt(){let{t:e}=z(),{allPosts:t,blogOverrides:n,updateBlogOverrides:r}=U(),[i,a]=(0,G.useState)(null),[o,s]=(0,G.useState)({title:``,hindiTitle:``,slug:``,excerpt:``,bodyText:``,date:``}),[c,l]=(0,G.useState)(``),[u,d]=(0,G.useState)(null),[f,p]=(0,G.useState)(``),m=(0,G.useRef)(null);function h(e){p(e),clearTimeout(m.current),m.current=setTimeout(()=>p(``),2500)}function g(e,t){if(e.custom){let i=n.custom.map(n=>n.slug===e.slug?{...n,published:t}:n);r({...n,custom:i})}else r({...n,published:{...n.published,[e.slug]:t}});t&&Je(qe(e.slug))}function _(e){a(e.slug),l(``),s({title:e.title,hindiTitle:e.hindiTitle||``,slug:e.slug,excerpt:e.excerpt||``,bodyText:ye(e.body),date:e.date||b()})}function v(){a(`new`),l(``),s({title:``,hindiTitle:``,slug:``,excerpt:``,bodyText:``,date:b()})}function y(){let e=_e(o.slug||o.title);if(!o.title.trim())return l(`Please enter a title.`);if(!e)return l(`Please enter a slug (URL name).`);if(!o.bodyText.trim())return l(`Please write the article body.`);let s=Ft(o.title)||Ft(o.hindiTitle)||Ft(o.excerpt)||Ft(o.bodyText);if(s)return l(It(s));let c=Se(o.bodyText),u=o.bodyText.split(/\s+/).filter(Boolean).length,d=`${Math.max(1,Math.round(u/180))} min read`,f={title:o.title.trim(),hindiTitle:o.hindiTitle.trim(),excerpt:o.excerpt.trim(),body:c,date:o.date||b(),readTime:d};if(i===`new`){if(t.some(t=>t.slug===e))return l(`An article with this slug already exists.`);r({...n,custom:[{...f,slug:e,published:!1},...n.custom]})}else{if(e!==i&&t.some(t=>t.slug===e))return l(`An article with this slug already exists.`);if(t.find(e=>e.slug===i)?.custom){let t=n.custom.map(t=>t.slug===i?{...t,...f,slug:e}:t);r({...n,custom:t})}else r({...n,edits:{...n.edits,[i]:f}})}a(null)}function x(e){r({...n,custom:n.custom.filter(t=>t.slug!==e.slug)}),i===e.slug&&a(null),d(null),h(`Deleted`)}return(0,K.jsxs)(`div`,{className:`space-y-4`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,K.jsx)(`p`,{className:`text-sm text-muted`,children:`Publish or hide articles, edit them, or add new ones. Changes show on the Blog page immediately.`}),(0,K.jsx)(`button`,{type:`button`,onClick:v,className:`min-h-[48px] rounded-full bg-navy px-4 py-2.5 text-sm font-semibold text-ivory transition-transform hover:scale-[1.02]`,children:`+ Add Article`})]}),i&&(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-5 shadow-card ring-1 ring-gold/50`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:i===`new`?`New Article`:`Edit Article`}),(0,K.jsxs)(`div`,{className:`mt-4 space-y-4`,children:[(0,K.jsx)(Z,{label:e.admBlogTitleEn,children:(0,K.jsx)(`input`,{type:`text`,value:o.title,onChange:e=>s({...o,title:e.target.value}),className:Q,placeholder:`e.g. Root Canal — What to Expect`})}),(0,K.jsx)(Z,{label:e.admBlogTitleHi,children:(0,K.jsx)(`input`,{type:`text`,value:o.hindiTitle,onChange:e=>s({...o,hindiTitle:e.target.value}),className:Q,placeholder:`हिंदी शीर्षक`})}),(0,K.jsxs)(`div`,{className:`grid gap-4 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.admBlogSlug,hint:i!==`new`&&!t.find(e=>e.slug===i)?.custom?e.admBlogSlugHintFixed:e.admBlogSlugHint,children:(0,K.jsx)(`input`,{type:`text`,value:o.slug,onChange:e=>s({...o,slug:e.target.value}),className:Q,placeholder:`root-canal-what-to-expect`,disabled:i!==`new`&&!t.find(e=>e.slug===i)?.custom})}),(0,K.jsx)(Z,{label:e.admBlogDate,children:(0,K.jsx)(`input`,{type:`date`,value:o.date,onChange:e=>s({...o,date:e.target.value}),className:Q})})]}),(0,K.jsx)(Z,{label:e.admBlogSummary,children:(0,K.jsx)(`textarea`,{value:o.excerpt,onChange:e=>s({...o,excerpt:e.target.value}),className:Q,rows:2,placeholder:`One or two lines about the article…`})}),(0,K.jsx)(Z,{label:e.admBlogBody,hint:e.admBlogBodyHint,children:(0,K.jsx)(`textarea`,{value:o.bodyText,onChange:e=>s({...o,bodyText:e.target.value}),className:Q,rows:10,placeholder:`## First heading
Write the paragraph here…

## Second heading
More text…`})}),c&&(0,K.jsx)(`p`,{className:`text-sm font-medium text-red-600`,children:c}),(0,K.jsxs)(`div`,{className:`flex flex-wrap gap-2`,children:[(0,K.jsx)(`button`,{type:`button`,onClick:y,className:`min-h-[48px] rounded-full bg-gold px-5 py-2.5 text-sm font-bold text-navydeep`,children:`Save Article`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>a(null),className:`min-h-[48px] rounded-full border border-navy/15 px-5 py-2.5 text-sm font-semibold text-navy`,children:`Cancel`})]})]})]}),(0,K.jsx)(`div`,{className:`space-y-3`,children:t.map(e=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-start justify-between gap-3`,children:[(0,K.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,K.jsx)(`p`,{className:`font-semibold text-navy`,children:e.title}),(0,K.jsxs)(`p`,{className:`mt-0.5 text-xs text-muted`,children:[`/blog/`,e.slug,` · `,e.date,` · `,e.custom?`Added by admin`:`Built-in`,` ·`,` `,e.published?`Published`:`Hidden`]})]}),(0,K.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`text-xs font-medium text-muted`,children:e.published?`On`:`Off`}),(0,K.jsx)(Bt,{on:e.published,onChange:t=>g(e,t),label:e.title})]})]}),(0,K.jsxs)(`div`,{className:`mt-3 flex flex-wrap gap-2`,children:[(0,K.jsx)(`button`,{type:`button`,onClick:()=>_(e),className:`min-h-[44px] rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-navy hover:text-ivory`,children:`Edit`}),e.custom&&(u===e.slug?(0,K.jsxs)(`span`,{className:`flex items-center gap-1.5`,children:[(0,K.jsx)(`span`,{className:`text-xs font-semibold text-red-600`,children:`Pakka delete?`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>x(e),className:`min-h-[44px] rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white`,children:`Haan`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>d(null),className:`min-h-[44px] rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy`,children:`Nahi`})]}):(0,K.jsx)(`button`,{type:`button`,onClick:()=>d(e.slug),className:`min-h-[44px] rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50`,children:`Delete`}))]})]},e.slug))}),(0,K.jsx)(Vt,{text:f})]})}function Gt(){let{t:e}=z(),[t,n]=(0,G.useState)(()=>F(`staff`)),[r,i]=(0,G.useState)({name:``,role:`reception`,pin:``}),[a,o]=(0,G.useState)(``),[s,l]=(0,G.useState)(!1);function u(){n(F(`staff`))}function d(){if(!r.name.trim())return o(e.stfNameErr);if(!/^\d{4,8}$/.test(r.pin.trim()))return o(e.stfPinErr);if(!c(`staff`,{name:r.name.trim(),role:r.role,pin:r.pin.trim()}).saved)return o(e.osStorageFull);o(``),i({name:``,role:`reception`,pin:``}),l(!0),setTimeout(()=>l(!1),2500),u()}function f(e){k(`staff`,e),u()}let p=t=>t===`doctor`?e.osRoleDoctor:t===`reception`?e.osRoleReception:e.osRoleAdmin;return(0,K.jsxs)(`div`,{className:`mt-6 rounded-xl bg-cream/70 px-4 py-4`,children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.stfTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.stfDemoNote}),t.length===0?(0,K.jsx)(`p`,{className:`mt-3 text-sm text-muted`,children:e.stfEmpty}):(0,K.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5`,children:t.map(t=>(0,K.jsxs)(`li`,{className:`flex flex-wrap items-center justify-between gap-2 py-2 text-sm`,children:[(0,K.jsxs)(`span`,{className:`font-semibold text-navy`,children:[t.name,` `,(0,K.jsxs)(`span`,{className:`font-normal text-muted`,children:[`· `,p(t.role)]})]}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>f(t.id),className:`min-h-[44px] rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50`,children:e.stfDelete})]},t.id))}),(0,K.jsxs)(`div`,{className:`mt-4 grid gap-3 sm:grid-cols-3`,children:[(0,K.jsx)(Z,{label:e.stfName,children:(0,K.jsx)(`input`,{type:`text`,value:r.name,onChange:e=>i({...r,name:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.stfRole,children:(0,K.jsxs)(`select`,{value:r.role,onChange:e=>i({...r,role:e.target.value}),className:Q,children:[(0,K.jsx)(`option`,{value:`admin`,children:e.osRoleAdmin}),(0,K.jsx)(`option`,{value:`doctor`,children:e.osRoleDoctor}),(0,K.jsx)(`option`,{value:`reception`,children:e.osRoleReception})]})}),(0,K.jsx)(Z,{label:e.stfPin,children:(0,K.jsx)(`input`,{type:`text`,inputMode:`numeric`,value:r.pin,onChange:e=>i({...r,pin:e.target.value}),className:Q,maxLength:8})})]}),a&&(0,K.jsx)(`p`,{className:`mt-2 text-sm font-medium text-red-600`,children:a}),(0,K.jsx)(`button`,{type:`button`,onClick:d,className:`mt-3 min-h-[48px] rounded-full bg-navy px-5 py-2.5 text-sm font-bold text-ivory`,children:s?`Saved ✓`:e.stfAdd})]})}var Kt=[{email:`doctor@example-clinic.in`,role:`doctor`},{email:`reception@example-clinic.in`,role:`reception`},{email:`admin@example-clinic.in`,role:`admin`}];function qt(){let{t:e}=z(),[t,n]=(0,G.useState)(()=>x()),[r,i]=(0,G.useState)(!1);(0,G.useEffect)(()=>{let e=()=>n(x());return e(),window.addEventListener(I,e),window.addEventListener(`storage`,e),()=>{window.removeEventListener(I,e),window.removeEventListener(`storage`,e)}},[]);async function a(){i(!0),await C().catch(()=>{}),n(x()),i(!1)}async function o(){i(!0),await re().catch(()=>{}),n(x()),i(!1)}return(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.saTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.saNote}),(0,K.jsxs)(`div`,{className:`mt-3 flex flex-wrap items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`inline-flex min-h-[32px] items-center rounded-full px-3 py-1 text-xs font-bold ${t.signedIn?`bg-teal/15 text-tealdark ring-1 ring-teal/40`:`bg-navy/5 text-muted ring-1 ring-navy/10`}`,children:t.signedIn?`${e.saSignedInAs} ${t.email}`:e.saNotSignedIn}),t.signedIn&&(0,K.jsx)(`button`,{type:`button`,onClick:a,disabled:r,className:`min-h-[44px] rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60`,children:e.saSignOut}),(0,K.jsx)(`button`,{type:`button`,onClick:o,disabled:r,className:`min-h-[44px] rounded-full border border-navy/15 px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-navy/5 disabled:opacity-60`,children:e.saSendWaiting})]}),(0,K.jsx)(`p`,{className:`mt-4 text-xs font-semibold text-navy`,children:e.saExamplesTitle}),(0,K.jsx)(`ul`,{className:`mt-1 space-y-1`,children:Kt.map(t=>(0,K.jsxs)(`li`,{className:`text-xs text-muted`,children:[(0,K.jsx)(`span`,{className:`font-mono`,children:t.email}),` → `,t.role===`doctor`?e.osRoleDoctor:t.role===`reception`?e.osRoleReception:e.osRoleAdmin]},t.email))}),(0,K.jsx)(`p`,{className:`mt-4 text-xs font-semibold text-navy`,children:e.saStepsTitle}),(0,K.jsxs)(`ol`,{className:`mt-1 space-y-1 text-xs text-muted`,children:[(0,K.jsx)(`li`,{children:e.saStep1}),(0,K.jsx)(`li`,{children:e.saStep2}),(0,K.jsx)(`li`,{children:e.saStep3}),(0,K.jsx)(`li`,{children:e.saStep4})]}),(0,K.jsx)(`p`,{className:`mt-2 text-xs text-muted`,children:e.saRoleNote})]})}function Jt(){let{t:e}=z(),{settings:t,updateSettings:n}=U(),[r,i]=(0,G.useState)(t.supabaseUrl||``),[o,s]=(0,G.useState)(t.supabaseKey||``),[c,l]=(0,G.useState)(null),[u,m]=(0,G.useState)(!1),[h,g]=(0,G.useState)(!1),[_,v]=(0,G.useState)(``),[y,b]=(0,G.useState)(()=>se()),[x,ee]=(0,G.useState)(()=>te()),[S,C]=(0,G.useState)(``),w=()=>{b(se()),ee(te())};(0,G.useEffect)(()=>{let e=!0;return(async()=>{try{let t=(await caches.keys()).filter(e=>e.startsWith(`shivaaye-`));e&&C(t.length?t.join(`, `):`none`)}catch{e&&C(`n/a`)}})(),()=>{e=!1}},[]),(0,G.useEffect)(()=>{let e=()=>w();return window.addEventListener(I,e),()=>window.removeEventListener(I,e)},[]),(0,G.useEffect)(()=>{let e=!0;return re().catch(()=>{}).finally(()=>{e&&w()}),()=>{e=!1}},[]),(0,G.useEffect)(()=>{i(t.supabaseUrl||``),s(t.supabaseKey||``)},[t.supabaseUrl,t.supabaseKey]);let E=t=>t===`both`?e.sbErrBoth:t===`url`?e.sbErrUrl:t===`secret`?e.sbErrSecret:e.sbErrKey;function O(){let e=p(r,o);e.ok?(n({...t,supabaseUrl:e.empty?``:e.url,supabaseKey:e.empty?``:e.key,supabaseLastTest:``,supabaseLastTestAt:``}),ae(),w(),m(!0),setTimeout(()=>m(!1),2500)):l({ok:!1,msg:E(e.error)})}async function k(){let i=p(r,o);if(i.empty&&d()){l(`testing`);let t=await le(a.url,a.anonKey);t.ok?l({ok:!0,msg:e.sbTestOk}):t.step===`key`?l({ok:!1,msg:B(e.sbTestKeyFail,{n:t.status})}):t.step===`schema`?l({ok:!1,msg:e.sbTestSchemaFail}):t.step===`schema-outdated`?l({ok:!1,msg:e.sbTestSchemaOutdated}):l({ok:!1,msg:e.sbTestNetFail}),w();return}if(!i.ok||i.empty){l({ok:!1,msg:E(i.error||`both`)});return}l(`testing`);let s=await le(i.url,i.key);s.ok?l({ok:!0,msg:e.sbTestOk}):s.step===`key`?l({ok:!1,msg:B(e.sbTestKeyFail,{n:s.status})}):s.step===`schema`?l({ok:!1,msg:e.sbTestSchemaFail}):s.step===`schema-outdated`?l({ok:!1,msg:e.sbTestSchemaOutdated}):l({ok:!1,msg:e.sbTestNetFail}),i.url===t.supabaseUrl&&i.key===t.supabaseKey&&n({...t,supabaseLastTest:s.ok?`ok`:`fail`,supabaseLastTestAt:new Date().toISOString()}),w()}let[A,j]=(0,G.useState)(``);(0,G.useEffect)(()=>{if(!A)return;let e=setTimeout(()=>j(``),2e3);return()=>clearTimeout(e)},[A]);async function M(t,n){let r=await Ne(t);r&&j(n),l(r?{ok:!0,msg:e.sbSqlCopied}:{ok:!1,msg:e.sbTestNetFail})}function N(e,t){let n=URL.createObjectURL(new Blob([e],{type:`text/plain;charset=utf-8`})),r=document.createElement(`a`);r.href=n,r.download=t,document.body.appendChild(r),r.click(),document.body.removeChild(r),URL.revokeObjectURL(n)}async function ne(){if(!h){g(!0),v(``);try{let t=await T();v(t.ok?e.osMigrateOk:e.osMigrateFail)}catch{v(e.osMigrateFail)}finally{g(!1),w()}}}async function ie(){await re(),w()}let P=D()===`supabase`,F=!!(t.supabaseUrl&&t.supabaseKey),oe=d(),L=!F&&!P?{text:e.sbLocal,cls:`bg-navy/5 text-muted ring-1 ring-navy/10`}:!F&&oe?{text:e.sbBuiltIn,cls:`bg-teal/15 text-tealdark ring-1 ring-teal/40`}:t.supabaseLastTest===`ok`?{text:e.sbConnected,cls:`bg-teal/15 text-tealdark ring-1 ring-teal/40`}:t.supabaseLastTest===`fail`?{text:e.sbTestFailedBadge,cls:`bg-red-50 text-red-700 ring-1 ring-red-200`}:{text:e.sbKeysSaved,cls:`bg-amber-50 text-amber-800 ring-1 ring-amber-300/60`};return(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.sbTitle}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.sbNote})]}),(0,K.jsx)(`span`,{className:`inline-flex min-h-[32px] items-center rounded-full px-3 py-1 text-xs font-bold ${L.cls}`,children:L.text})]}),(0,K.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.sbUrl,children:(0,K.jsx)(`input`,{type:`text`,value:r,onChange:e=>i(e.target.value.trim()),className:Q,placeholder:`https://xxxx.supabase.co`,autoComplete:`off`})}),(0,K.jsx)(Z,{label:e.sbKey,children:(0,K.jsx)(`input`,{type:`password`,value:o,onChange:e=>s(e.target.value.trim()),className:Q,placeholder:`sb_publishable_…`,autoComplete:`off`})})]}),(0,K.jsx)(`p`,{className:`mt-2 text-xs text-muted`,children:e.sbKeyHint}),oe&&!F&&(0,K.jsx)(`p`,{className:`mt-2 rounded-lg bg-teal/10 px-3 py-2 text-xs font-medium text-tealdark`,children:e.sbBuiltInNote}),(0,K.jsxs)(`div`,{className:`mt-3 flex flex-wrap gap-2`,children:[(0,K.jsx)(`button`,{type:`button`,onClick:O,className:`min-h-[44px] rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-ivory`,children:u?e.sbSaved:e.sbSave}),(0,K.jsx)(`button`,{type:`button`,onClick:k,disabled:c===`testing`,className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy disabled:opacity-60`,children:c===`testing`?e.sbTesting:e.sbTest}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>M(Ye,`schema`),className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:A===`schema`?`Copied ✓`:e.sbCopySql}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>N(Ye,`supabase-schema.sql`),className:`inline-flex min-h-[44px] items-center rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbDownloadSql}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>M(Xe,`catchup`),className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:A===`catchup`?`Copied ✓`:e.sbCopyCatchup}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>N(Xe,`supabase-schema-catchup.sql`),className:`inline-flex min-h-[44px] items-center rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbDownloadCatchup})]}),c&&c!==`testing`&&(0,K.jsx)(`p`,{className:`mt-3 text-sm font-medium ${c.ok?`text-tealdark`:`text-red-700`}`,children:c.msg}),(0,K.jsx)(`p`,{className:`mt-3 text-xs leading-relaxed text-muted`,children:e.sbSteps}),(0,K.jsx)(`p`,{className:`mt-2 text-xs leading-relaxed text-muted`,children:e.sbDeviceNote}),(P||y.pending>0||y.lastError)&&(0,K.jsxs)(`div`,{className:`mt-4 border-t border-navy/10 pt-3`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,K.jsx)(`button`,{type:`button`,onClick:ne,disabled:h,className:`min-h-[44px] rounded-full bg-gold px-5 py-2.5 text-sm font-bold text-navydeep disabled:opacity-60`,children:h?e.sbMigrating:e.sbMigrate}),y.pending>0&&(0,K.jsx)(`button`,{type:`button`,onClick:ie,className:`min-h-[44px] rounded-full border border-navy/15 bg-white px-5 py-2.5 text-sm font-semibold text-navy`,children:e.sbRetry}),(0,K.jsxs)(`span`,{className:`text-sm text-muted`,children:[e.sbPending,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.pending})]}),y.deferred>0&&(0,K.jsxs)(`span`,{className:`text-sm text-muted`,children:[e.sbDeferred,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.deferred})]})]}),_&&(0,K.jsx)(`p`,{className:`mt-2 text-sm font-medium text-tealdark`,children:_}),y.lastError&&(0,K.jsx)(`p`,{className:`mt-1 text-xs text-red-700`,children:y.lastError}),y.lastDrift&&(0,K.jsx)(`p`,{className:`mt-1 text-xs text-amber-700`,children:y.lastDrift})]}),(0,K.jsxs)(`div`,{className:`mt-4 border-t border-navy/10 pt-3`,children:[(0,K.jsx)(`p`,{className:`text-xs font-bold uppercase tracking-wide text-navy`,children:e.sbDiagTitle}),(0,K.jsxs)(`dl`,{className:`mt-2 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2`,children:[(0,K.jsxs)(`div`,{children:[e.sbDiagBuild,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:f})]}),(0,K.jsxs)(`div`,{children:[e.sbDiagSw,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:S||`…`})]}),(0,K.jsxs)(`div`,{children:[e.sbDiagMode,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.mode})]}),(0,K.jsxs)(`div`,{children:[e.sbDiagLastDrain,`:`,` `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.lastDrainAt?`${new Date(y.lastDrainAt).toLocaleString()} · ${y.lastDrainSent} ${e.sbDiagSent} · ${y.lastDrainRemaining} ${e.sbDiagLeft}`:e.sbDiagNever})]}),(0,K.jsxs)(`div`,{children:[e.sbDiagLastOk,`:`,` `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.lastOkAt?new Date(y.lastOkAt).toLocaleString():e.sbDiagNever})]}),(0,K.jsxs)(`div`,{children:[e.sbPending,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.pending}),` · `,e.sbDiagDeferredTag,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:y.deferred})]})]}),(0,K.jsxs)(`p`,{className:`mt-2 text-xs font-semibold text-navy`,children:[e.sbDiagEntries,` (`,x.length,`)`]}),x.length===0?(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.sbDiagNoEntries}):(0,K.jsx)(`ul`,{className:`mt-1 max-h-48 space-y-1 overflow-y-auto text-xs text-muted`,children:x.map(t=>(0,K.jsxs)(`li`,{className:`rounded-lg bg-white/70 px-2 py-1 ring-1 ring-navy/5`,children:[(0,K.jsx)(`strong`,{className:`text-navy`,children:t.entity}),` · `,t.op,` · `,t.id,` · `,t.tries,` `,e.sbDiagTries,t.deferred?` · ${e.sbDiagDeferredTag}`:``,t.lastError?(0,K.jsx)(`span`,{className:`block text-red-700`,children:t.lastError}):null]},`${t.entity}:${t.id}`))})]})]})}function Yt(){let{t:e}=z(),{settings:t,updateSettings:n}=U(),[r,i]=(0,G.useState)(t),[a,o]=(0,G.useState)(!1),[s,c]=(0,G.useState)(``),[l,u]=(0,G.useState)(!1),[d,f]=(0,G.useState)(!1);(0,G.useEffect)(()=>{l||i(t)},[t,l]);function p(e){i(t=>({...t,...e})),u(!0),c(``)}function h(e){i(t=>({...t,...e})),n({...t,...e}),o(!0),setTimeout(()=>o(!1),2500)}function g(){let e=Lt(r.phoneDisplay);if(!e)return c(`Phone (display) must be a valid Indian mobile number (10 digits, starting 6–9).`);let i=Lt(r.phoneTel);if(!i)return c(`Phone (for Call button) must be a valid Indian mobile number (10 digits, starting 6–9).`);let a=Lt(r.whatsapp);if(!a)return c(`WhatsApp number must be a valid Indian mobile number (10 digits, starting 6–9).`);if(!String(r.hours||``).trim())return c(`Clinic hours cannot be empty.`);let s=m(r.lunchStart||`1:30 PM`),l=m(r.lunchEnd||`2:30 PM`);if(s===null||l===null||l<=s)return c(`Lunch break end must be after lunch break start.`);let d=Ft(r.hours);if(d)return c(It(d));let f=Ft(r.announcementText);if(f)return c(It(f));let p=Ft(r.heroVariantB)||Ft(r.heroVariantBHi);if(p)return c(It(p));if(r.upiId&&!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(String(r.upiId).trim()))return c(`UPI ID does not look valid — it should look like name@bank.`);c(``),n({...r,features:t.features,integrations:t.integrations,compliance:t.compliance,supabaseUrl:t.supabaseUrl,supabaseKey:t.supabaseKey,supabaseLastTest:t.supabaseLastTest,supabaseLastTestAt:t.supabaseLastTestAt,phoneDisplay:`+91 ${e.slice(0,5)} ${e.slice(5)}`,phoneTel:`+91${i}`,whatsapp:`91${a}`,announcementText:String(r.announcementText||``).slice(0,120)}),ae(),u(!1),o(!0),setTimeout(()=>o(!1),2500)}return(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`text-sm text-muted`,children:`Toggles apply immediately. Press Save to apply text changes (phone, hours, announcement text).`}),(0,K.jsxs)(`div`,{className:`mt-5 grid gap-4 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.admPhoneDisplay,children:(0,K.jsx)(`input`,{type:`text`,value:r.phoneDisplay,onChange:e=>p({phoneDisplay:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.admPhoneCall,children:(0,K.jsx)(`input`,{type:`tel`,value:r.phoneTel,onChange:e=>p({phoneTel:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.admWhatsappNum,children:(0,K.jsx)(`input`,{type:`tel`,value:r.whatsapp,onChange:e=>p({whatsapp:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.admClinicHours,children:(0,K.jsx)(`input`,{type:`text`,value:r.hours,onChange:e=>p({hours:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.admLunchStart,badge:r.lunchExample?e.exBadge:``,hint:r.lunchExample?e.exNote:e.admLunchHint,children:(0,K.jsx)(`select`,{value:r.lunchStart||`1:30 PM`,onChange:e=>p({lunchStart:e.target.value,lunchExample:!1}),className:Q,children:R(10,20).map(e=>(0,K.jsx)(`option`,{value:e,children:e},e))})}),(0,K.jsx)(Z,{label:e.admLunchEnd,badge:r.lunchExample?e.exBadge:``,children:(0,K.jsx)(`select`,{value:r.lunchEnd||`2:30 PM`,onChange:e=>p({lunchEnd:e.target.value,lunchExample:!1}),className:Q,children:R(10,20).map(e=>(0,K.jsx)(`option`,{value:e,children:e},e))})}),(0,K.jsx)(Z,{label:e.gstin,badge:H(r.gstin)?e.exBadge:``,hint:H(r.gstin)?e.exNote:``,children:(0,K.jsx)(`input`,{type:`text`,value:r.gstin||``,onChange:e=>p({gstin:e.target.value.toUpperCase().slice(0,15)}),className:Q,placeholder:`e.g. 08ABCDE1234F1Z5`})}),(0,K.jsx)(Z,{label:e.gstRate,children:(0,K.jsx)(`input`,{type:`text`,inputMode:`numeric`,value:r.gstRate||``,onChange:e=>p({gstRate:e.target.value}),className:Q,placeholder:`e.g. 18`})}),(0,K.jsx)(Z,{label:e.upiIdLabel,badge:H(r.upiId)?e.exBadge:``,hint:H(r.upiId)?e.exNote:``,children:(0,K.jsx)(`input`,{type:`text`,value:r.upiId||``,onChange:e=>p({upiId:e.target.value.trim()}),className:Q,placeholder:`e.g. clinic@okhdfcbank`})}),(0,K.jsx)(Z,{label:e.regNoLabel,badge:H(r.doctorRegNo)?e.exBadge:``,hint:H(r.doctorRegNo)?e.exNote:``,children:(0,K.jsx)(`input`,{type:`text`,value:r.doctorRegNo||``,onChange:e=>p({doctorRegNo:e.target.value}),className:Q,placeholder:`e.g. RMC-12345`})}),(0,K.jsx)(Z,{label:e.grievanceLabel,badge:H(r.grievanceOfficer)?e.exBadge:``,hint:H(r.grievanceOfficer)?e.exNote:``,children:(0,K.jsx)(`input`,{type:`text`,value:r.grievanceOfficer||``,onChange:e=>p({grievanceOfficer:e.target.value}),className:Q,placeholder:`e.g. Dr. Aakash Kumar Singh`})})]}),(0,K.jsxs)(`div`,{className:`mt-6 space-y-5`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3 rounded-xl bg-cream/70 px-4 py-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.admOnlineBooking}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.admOnlineBookingNote})]}),(0,K.jsx)(Bt,{on:r.bookingOn,onChange:e=>h({bookingOn:e,features:{...t.features||{},booking:e}}),label:e.admOnlineBooking})]}),(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3 rounded-xl bg-cream/70 px-4 py-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.admLunchBlocks}),(0,K.jsxs)(`p`,{className:`text-xs text-muted`,children:[e.admLunchBlocksNote,r.lunchExample?` ${e.admLunchExampleNote}`:``]})]}),(0,K.jsx)(Bt,{on:r.lunchBreakOn!==!1,onChange:e=>h({lunchBreakOn:e}),label:e.admLunchBlocks})]}),(0,K.jsxs)(`div`,{className:`rounded-xl bg-cream/70 px-4 py-3`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.admAnnounceBar}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.admAnnounceNote})]}),(0,K.jsx)(Bt,{on:r.announcementOn,onChange:e=>h({announcementOn:e}),label:e.admAnnounceBar})]}),r.announcementOn&&(0,K.jsx)(`input`,{type:`text`,value:r.announcementText,onChange:e=>p({announcementText:e.target.value}),className:`${Q} mt-3`,maxLength:120,placeholder:`e.g. Clinic open on Sunday this week, 10 AM – 2 PM`})]})]}),s&&(0,K.jsx)(`p`,{className:`mt-4 text-sm font-medium text-red-600`,children:s}),(0,K.jsxs)(`div`,{className:`mt-6 flex flex-wrap gap-2`,children:[(0,K.jsx)(`button`,{type:`button`,onClick:g,className:`min-h-[48px] rounded-full bg-gold px-5 py-2.5 text-sm font-bold text-navydeep`,children:a?`Saved ✓`:`Save Settings`}),d?(0,K.jsxs)(`span`,{className:`flex items-center gap-1.5`,children:[(0,K.jsx)(`span`,{className:`text-xs font-semibold text-red-600`,children:`Pakka reset? Custom settings will be lost.`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>{i(be),n(be),u(!1),c(``),f(!1),o(!0),setTimeout(()=>o(!1),2500)},className:`min-h-[48px] rounded-full bg-red-600 px-4 py-2.5 text-sm font-bold text-white`,children:`Haan`}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>f(!1),className:`min-h-[48px] rounded-full border border-navy/15 px-4 py-2.5 text-sm font-semibold text-navy`,children:`Nahi`})]}):(0,K.jsx)(`button`,{type:`button`,onClick:()=>f(!0),className:`min-h-[48px] rounded-full border border-navy/15 px-5 py-2.5 text-sm font-semibold text-navy`,children:`Reset to Defaults`})]}),(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.abTitle}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.abNote})]}),(0,K.jsx)(Bt,{on:r.abTestOn===!0,onChange:e=>h({abTestOn:e}),label:e.abTitle})]}),(0,K.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.abHeadlineB,children:(0,K.jsx)(`input`,{type:`text`,value:r.heroVariantB||``,onChange:e=>p({heroVariantB:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.abHeadlineBHi,children:(0,K.jsx)(`input`,{type:`text`,value:r.heroVariantBHi||``,onChange:e=>p({heroVariantBHi:e.target.value}),className:Q})})]}),(0,K.jsx)(`p`,{className:`mt-2 text-xs text-muted`,children:e.abHint})]}),(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.hlTitle}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.hlNote})]}),(0,K.jsx)(Bt,{on:r.headlineRotationOn!==!1,onChange:e=>h({headlineRotationOn:e}),label:e.hlTitle})]}),r.headlineRotationOn===!1&&(0,K.jsx)(`p`,{className:`mt-2 text-xs text-muted`,children:e.hlOffNote}),(0,K.jsx)(`p`,{className:`mt-3 text-xs font-bold uppercase tracking-wide text-muted`,children:e.hlPool}),(0,K.jsx)(`ol`,{className:`mt-2 space-y-2`,children:ge.map((e,t)=>(0,K.jsxs)(`li`,{className:`rounded-lg bg-white/70 px-3 py-2 ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`text-sm font-semibold text-navy`,children:[t+1,`. `,e.en.title]}),(0,K.jsx)(`p`,{className:`text-sm text-muted`,children:e.hi.title})]},e.id))})]}),(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl border border-navy/10 bg-white px-4 py-4 shadow-card`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`text-sm font-semibold text-navy`,children:e.ntTitle}),(0,K.jsx)(`p`,{className:`text-xs text-muted`,children:e.ntIntro})]}),(0,K.jsx)(Bt,{on:r.emailNotifyOn===!0,onChange:e=>h({emailNotifyOn:e}),label:e.ntTitle})]}),(0,K.jsxs)(`div`,{className:`mt-3 grid gap-3 sm:grid-cols-2`,children:[(0,K.jsx)(Z,{label:e.ntEmail,badge:H(r.doctorNotifyEmail)?e.ntExampleBadge:``,hint:e.ntEmailHint,children:(0,K.jsx)(`input`,{type:`email`,value:r.doctorNotifyEmail||``,onChange:e=>p({doctorNotifyEmail:e.target.value}),className:Q})}),(0,K.jsx)(Z,{label:e.ntProvider,hint:e.ntEdgeHint,children:(0,K.jsxs)(`select`,{value:r.emailProvider||``,onChange:e=>p({emailProvider:e.target.value}),className:Q,children:[(0,K.jsx)(`option`,{value:``,children:e.ntProviderNone}),(0,K.jsx)(`option`,{value:`supabase-edge`,children:e.ntProviderEdge})]})}),(0,K.jsx)(Z,{label:e.ntFrom,children:(0,K.jsx)(`input`,{type:`email`,value:r.emailFrom||``,onChange:e=>p({emailFrom:e.target.value}),className:Q})})]}),(0,K.jsx)(`p`,{className:`mt-3 text-sm font-semibold text-navy`,children:Me(r)===`ready`?e.ntStatusReady:Me(r)===`not_configured`?e.ntStatusNotConfigured:e.ntStatusOff})]}),(0,K.jsx)(Jt,{}),(0,K.jsx)(qt,{}),(0,K.jsx)(et,{}),(0,K.jsx)(tt,{}),(0,K.jsx)(Gt,{}),t.features?.careCards!==!1&&(0,K.jsx)(Ze,{}),(0,K.jsx)(Qe,{})]})}function $({label:e,value:t,max:n}){let r=n>0?Math.round(t/n*100):0;return(0,K.jsxs)(`div`,{children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between text-sm`,children:[(0,K.jsx)(`span`,{className:`font-medium text-navy`,children:e}),(0,K.jsx)(`span`,{className:`font-semibold text-tealdark`,children:t})]}),(0,K.jsx)(`div`,{className:`mt-1 h-3 overflow-hidden rounded-full bg-navy/10`,children:(0,K.jsx)(`div`,{className:`h-full rounded-full bg-gradient-to-r from-teal to-tealdark transition-all duration-500`,style:{width:`${r}%`}})})]})}function Xt(){let{t:e,lang:t}=z(),[n,r]=(0,G.useState)(()=>N());(0,G.useEffect)(()=>{let e=()=>r(N()),t=t=>{t.key&&t.key!==`shivaaye_bookings_v2`||e()};return window.addEventListener(P,e),window.addEventListener(`storage`,t),()=>{window.removeEventListener(P,e),window.removeEventListener(`storage`,t)}},[]);let i=Dt.map(e=>({label:e,value:n.filter(t=>t.status===e).length})),a={};n.forEach(e=>{a[e.treatment]=(a[e.treatment]||0)+1});let o=Object.entries(a).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value),s=Math.max(0,...i.map(e=>e.value)),c=Math.max(0,...o.map(e=>e.value)),l=b().slice(0,7),u=F(`payments`),d=u.reduce((e,t)=>e+(t.entries||[]).filter(e=>String(e.date||``).startsWith(l)&&!e.voidedAt).reduce((e,t)=>e+(Number(t.amount)||0),0),0),f=F(`treatments_done`),p={};f.forEach(e=>{p[e.treatment]=(p[e.treatment]||0)+1});let m=Object.entries(p).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value),h=Math.max(0,...m.map(e=>e.value)),g=F(`patients`).filter(e=>String(e.createdAt||``).startsWith(l)).length,_=n.filter(e=>e.status===`NoShow`).length,y=Ee(),x=je(u,n,l),ee=F(`patients`),S=e=>ee.find(t=>t.id===e)?.name||``,C=e=>ee.find(t=>t.id===e)?.mobile||``,w=Math.max(0,...y.byTreatment.map(e=>e.given)),[T,E]=(0,G.useState)(6),D=F(`expenses`),O=(0,G.useMemo)(()=>{let e=[],n=v();for(let r=T-1;r>=0;r--){let i=new Date(Date.UTC(n.year,n.month-1-r,1,12)),a=`${i.getUTCFullYear()}-${String(i.getUTCMonth()+1).padStart(2,`0`)}`,o=u.reduce((e,t)=>e+(t.entries||[]).filter(e=>String(e.date||``).startsWith(a)&&!e.voidedAt).reduce((e,t)=>e+Math.max(0,Number(t.amount)||0),0),0),s=D.filter(e=>String(e.date||``).startsWith(a)).reduce((e,t)=>e+Math.max(0,Number(t.amount)||0),0),c=i.toLocaleDateString(t===`hi`?`hi-IN`:`en-IN`,{month:`short`,timeZone:`UTC`});e.push({mk:a,label:c,collections:o,expenses:s})}return e},[T,u,D,t]),k=Math.max(1,...O.map(e=>e.collections+e.expenses)),A=O.some(e=>e.collections>0||e.expenses>0),j=(0,G.useMemo)(()=>{let e=new Map(n.map(e=>[e.id,e.treatment])),t={};for(let n of u){let r=(n.entries||[]).filter(e=>!e.voidedAt).reduce((e,t)=>e+Math.max(0,Number(t.amount)||0),0);if(r<=0)continue;let i=n.appointmentId&&e.get(n.appointmentId)||n.desc&&n.desc.trim()||`Other treatment`;t[i]=(t[i]||0)+r}return Object.entries(t).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value).slice(0,6)},[u,n]),M=j.reduce((e,t)=>e+t.value,0);return(0,K.jsxs)(`div`,{className:`space-y-4`,children:[(0,K.jsxs)(`div`,{className:`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:n.length}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:`Total bookings`})]}),i.map(e=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:e.value}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.label})]},e.label))]}),(0,K.jsxs)(`div`,{className:`grid gap-4 lg:grid-cols-5`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5 lg:col-span-3`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.admMonthlyMoney}),(0,K.jsx)(`div`,{className:`flex gap-1`,role:`group`,"aria-label":e.admMonthlyMoney,children:[3,6,12].map(t=>(0,K.jsx)(`button`,{type:`button`,onClick:()=>E(t),"aria-pressed":T===t,className:`btn-press min-h-[44px] rounded-full px-3 py-1.5 text-xs font-bold ${T===t?`bg-navy text-ivory`:`border border-navy/15 text-navy hover:bg-cream`}`,children:B(e.admLastMonths,{n:t})},t))})]}),A?(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`div`,{className:`mt-4 flex h-44 items-end gap-2`,role:`img`,"aria-label":e.admMonthlyMoney,children:O.map(e=>(0,K.jsxs)(`div`,{className:`flex flex-1 flex-col items-center gap-1.5`,children:[(0,K.jsx)(`span`,{className:`text-xs font-bold tabular-nums text-navy`,children:e.collections?`₹${e.collections.toLocaleString(`en-IN`)}`:``}),(0,K.jsxs)(`div`,{className:`flex w-full max-w-[44px] flex-col justify-end overflow-hidden rounded-t-md`,style:{height:`${Math.max(4,(e.collections+e.expenses)/k*120)}px`},children:[(0,K.jsx)(`div`,{className:`w-full bg-tealdark`,style:{height:`${e.collections+e.expenses?e.collections/(e.collections+e.expenses)*100:0}%`}}),(0,K.jsx)(`div`,{className:`w-full bg-navy/25`,style:{height:`${e.collections+e.expenses?e.expenses/(e.collections+e.expenses)*100:0}%`}})]}),(0,K.jsx)(`span`,{className:`text-xs text-muted`,children:e.label})]},e.mk))}),(0,K.jsxs)(`div`,{className:`mt-3 flex flex-wrap gap-4 text-xs font-semibold text-muted`,children:[(0,K.jsxs)(`span`,{className:`flex items-center gap-1.5`,children:[(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`h-2.5 w-2.5 rounded-sm bg-tealdark`}),e.admCollections]}),(0,K.jsxs)(`span`,{className:`flex items-center gap-1.5`,children:[(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`h-2.5 w-2.5 rounded-sm bg-navy/25`}),e.admExpenses]})]})]}):(0,K.jsx)(`p`,{className:`mt-3 text-sm text-muted`,children:e.admNoMoneyData})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5 lg:col-span-2`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.admRevenueByTreatment}),M<=0?(0,K.jsx)(`p`,{className:`mt-3 text-sm text-muted`,children:e.admNoMoneyData}):(0,K.jsxs)(`div`,{className:`mt-4 flex flex-wrap items-center gap-4`,children:[(0,K.jsx)(`svg`,{width:`132`,height:`132`,viewBox:`0 0 132 132`,role:`img`,"aria-label":e.admRevenueByTreatment,className:`-rotate-90`,children:(()=>{let e=[`#0B2440`,`#1A6B80`,`#C9A86A`,`#2A9DB8`,`#7FB3C8`,`#D9C9A3`],t=2*Math.PI*54,n=0;return j.map((r,i)=>{let a=r.value/M,o=(0,K.jsx)(`circle`,{cx:`66`,cy:`66`,r:54,fill:`none`,stroke:e[i%e.length],strokeWidth:`18`,strokeDasharray:`${Math.max(0,a*t-2)} ${t}`,strokeDashoffset:-n*t},r.label);return n+=a,o})})()}),(0,K.jsx)(`ul`,{className:`min-w-[160px] flex-1 space-y-1.5 text-sm`,children:j.map((e,t)=>(0,K.jsxs)(`li`,{className:`flex items-center justify-between gap-3`,children:[(0,K.jsxs)(`span`,{className:`flex min-w-0 items-center gap-2`,children:[(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`h-2.5 w-2.5 shrink-0 rounded-sm`,style:{background:[`#0B2440`,`#1A6B80`,`#C9A86A`,`#2A9DB8`,`#7FB3C8`,`#D9C9A3`][t%6]}}),(0,K.jsx)(`span`,{className:`truncate font-semibold text-navy`,children:e.label})]}),(0,K.jsxs)(`span`,{className:`shrink-0 tabular-nums text-muted`,children:[`₹`,e.value.toLocaleString(`en-IN`),` · `,Math.round(e.value/M*100),`%`]})]},e.label))})]})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:`Bookings by Status`}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:i.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:s},e.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:`Bookings by Treatment`}),o.length===0?(0,K.jsx)(`p`,{className:`mt-3 text-sm text-muted`,children:`No bookings yet on this device.`}):(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:o.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:c},e.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.osReports}),(0,K.jsxs)(`div`,{className:`mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:[`₹`,d.toLocaleString(`en-IN`)]}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.osMonthlyCollections})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:f.length}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.osTreatmentsDoneCount})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:g}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.osNewPatients})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:_}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.osNoShows})]})]}),m.length>0&&(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`h3`,{className:`mt-5 font-sans text-base font-bold text-navy`,children:e.osTopTreatments}),(0,K.jsx)(`div`,{className:`mt-3 space-y-4`,children:m.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:h},e.label))})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.pnlTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-sm text-muted`,children:e.pnlNote}),(0,K.jsxs)(`div`,{className:`mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3`,children:[[1,2].map(t=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:[`₹`,x.chairs[t].revenue.toLocaleString(`en-IN`)]}),(0,K.jsxs)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:[B(e.pnlChair,{n:t}),` · `,e.pnlRevenue,` · `,B(e.pnlBills,{n:x.chairs[t].bills})]})]},t)),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:[`₹`,x.unassigned.revenue.toLocaleString(`en-IN`)]}),(0,K.jsxs)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:[e.pnlUnassigned,` · `,B(e.pnlBills,{n:x.unassigned.bills})]})]})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.caTitle}),(0,K.jsxs)(`div`,{className:`mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:y.given}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.caGiven})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:y.accepted}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.caAccepted})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:y.completed}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.caCompleted})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:[y.acceptancePct,`%`]}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.caAcceptance})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsxs)(`p`,{className:`font-sans tabular-nums text-2xl font-bold text-navy`,children:[y.completionPct,`%`]}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.caCompletion})]})]}),y.byTreatment.length>0&&(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`h3`,{className:`mt-5 font-sans text-base font-bold text-navy`,children:e.caByTreatment}),(0,K.jsx)(`div`,{className:`mt-3 space-y-4`,children:y.byTreatment.map(e=>(0,K.jsx)($,{label:`${e.treatment} · ${e.accepted}/${e.given} · ${e.acceptancePct}%`,value:e.accepted,max:w},e.treatment))})]}),(0,K.jsxs)(`h3`,{className:`mt-5 font-sans text-base font-bold text-navy`,children:[e.caPendingOld,` (`,y.pendingOld.length,`)`]}),y.pendingOld.length===0?(0,K.jsx)(`p`,{className:`mt-2 text-sm text-muted`,children:e.ptNoData}):(0,K.jsx)(`ul`,{className:`mt-2 divide-y divide-navy/5 text-sm`,children:y.pendingOld.map(n=>(0,K.jsxs)(`li`,{className:`flex flex-wrap items-center justify-between gap-2 py-2`,children:[(0,K.jsxs)(`span`,{children:[(0,K.jsx)(`span`,{className:`font-semibold text-navy`,children:S(n.patientId)}),` `,(0,K.jsxs)(`span`,{className:`text-muted`,children:[n.title,` · ₹`,(Number(n.totalEstimate)||0).toLocaleString(`en-IN`)]})]}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>Ae({patientId:n.patientId,mobile:C(n.patientId),template:`plan_followup`,lang:t,vars:{name:S(n.patientId),treatment:n.title,link:window.location.origin+window.location.pathname+`#/book`}}),className:`min-h-[44px] rounded-full border border-navy/15 px-4 py-2 text-sm font-semibold text-navy`,children:e.osQueueFollowup})]},n.id))})]})]})}var Zt={session_start:`anEvSession`,page_view:`anEvPage`,treatment_view:`anEvTreatment`,blog_view:`anEvBlog`,book_cta:`anEvBookCta`,call_click:`anEvCall`,whatsapp_click:`anEvWa`,directions_click:`anEvDir`,treatment_card:`anEvCard`,booking_start:`anEvBStart`,slot_selected:`anEvSlot`,booking_submit:`anEvSubmit`,booking_success:`anEvSuccess`,booking_error:`anEvError`,language_switch:`anEvLang`,faq_open:`anEvFaq`,rage_click:`anEvRage`,dead_click:`anEvDead`,page_time:`anEvPageTime`,section_time:`inEvSection`,scroll_max:`inEvScrollMax`};function Qt(){let{t:e,lang:t}=z(),{treatments:n}=U(),[r,i]=(0,G.useState)(()=>pe()),[a,o]=(0,G.useState)(`7d`),[s,c]=(0,G.useState)(!1),[l,u]=(0,G.useState)(!1);(0,G.useEffect)(()=>{if(!s)return;let e=setTimeout(()=>c(!1),5e3);return()=>clearTimeout(e)},[s]),(0,G.useEffect)(()=>{let e=()=>i(pe()),t=t=>{t.key&&t.key!==`shivaaye_analytics_v1`||e()};return window.addEventListener(ve,e),window.addEventListener(`storage`,t),()=>{window.removeEventListener(ve,e),window.removeEventListener(`storage`,t)}},[]);let d=b(),f=(0,G.useMemo)(()=>{let e=v();return Array.from({length:7},(t,n)=>{let r=new Date(Date.UTC(e.year,e.month-1,e.day-(6-n),12,0,0)),i=String(r.getUTCMonth()+1).padStart(2,`0`),a=String(r.getUTCDate()).padStart(2,`0`);return`${r.getUTCFullYear()}-${i}-${a}`})},[]),p=r.filter(e=>a===`all`?!0:a===`today`?e.day===d:f.includes(e.day)),m=e=>p.filter(t=>t.t===e).length,h=new Set(p.filter(e=>e.t===`page_view`).map(e=>e.sid)).size,g=m(`page_view`),_=m(`booking_success`),y={};p.filter(e=>e.t===`page_view`).forEach(e=>{y[e.route]=(y[e.route]||0)+1});let x=Object.entries(y).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value).slice(0,8),ee=e=>{let r=n.find(t=>t.slug===e);return r?t===`hi`?r.hindiName:r.name:e},S={};p.filter(e=>e.t===`treatment_view`&&e.slug).forEach(e=>{S[e.slug]=(S[e.slug]||0)+1});let C=Object.entries(S).map(([e,t])=>({label:ee(e),value:t})).sort((e,t)=>t.value-e.value).slice(0,8),w=[{label:e.anBookCta,value:m(`book_cta`)},{label:e.anCallCta,value:m(`call_click`)},{label:e.anWaCta,value:m(`whatsapp_click`)},{label:e.anDirCta,value:m(`directions_click`)}],T=e=>h>0?Math.round(e/h*100):0,E=e=>new Set(p.filter(t=>t.t===e).map(e=>e.sid)).size,D=[{label:e.anFStart,value:E(`booking_start`)},{label:e.anFSlot,value:E(`slot_selected`)},{label:e.anFSubmit,value:E(`booking_submit`)},{label:e.anFSuccess,value:E(`booking_success`)}],O=Math.max(0,...D.map(e=>e.value)),k=p.filter(e=>e.t===`session_start`),A=new Set(p.filter(e=>e.lang===`hi`||e.t===`language_switch`&&e.to===`hi`).map(e=>e.sid)),j=new Set(p.filter(e=>e.t===`page_view`).map(e=>e.sid)),M=[{label:`English`,value:[...j].filter(e=>!A.has(e)).length},{label:`हिंदी`,value:[...j].filter(e=>A.has(e)).length}],te=[{label:e.anMobile,value:k.filter(e=>e.device===`mobile`).length},{label:e.anDesktop,value:k.filter(e=>e.device===`desktop`).length}],N=f.map(e=>{let[n,i,a]=e.split(`-`).map(Number);return{label:new Date(Date.UTC(n,i-1,a,12)).toLocaleDateString(t===`hi`?`hi-IN`:`en-IN`,{weekday:`short`,timeZone:`UTC`}),value:r.filter(t=>t.t===`page_view`&&t.day===e).length}}),ne=Math.max(0,...N.map(e=>e.value)),re=[...p].slice(-20).reverse(),ie=e=>new Set(p.filter(t=>t.ab===e).map(e=>e.sid)).size,ae=e=>new Set(p.filter(t=>t.ab===e&&t.t===`booking_success`).map(e=>e.sid)).size,P=[{label:e.abVariantA,sessions:ie(`A`),bookings:ae(`A`)},{label:e.abVariantB,sessions:ie(`B`),bookings:ae(`B`)}],F=P.some(e=>e.sessions>0),oe=ue(),se=e=>new Set(p.filter(t=>t.hl===e).map(e=>e.sid)).size,I=e=>new Set(p.filter(t=>t.hl===e&&t.t===`booking_success`).map(e=>e.sid)).size,L=ge.map(e=>({id:e.id,label:e.en.title,sessions:se(e.id),bookings:I(e.id)})),ce=L.some(e=>e.sessions>0),R=p.filter(e=>e.t===`page_time`&&Number.isFinite(e.secs)),le=R.length?Math.round(R.reduce((e,t)=>e+t.secs,0)/R.length):0,de=m(`rage_click`),_e=m(`dead_click`),ye={};p.filter(e=>e.t===`page_view`).forEach(e=>{ye[e.sid]=e.route});let be={};Object.values(ye).forEach(e=>{be[e]=(be[e]||0)+1});let H=Object.entries(be).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value).slice(0,5),xe={};p.forEach(e=>{xe[e.sid]||(xe[e.sid]=[]),xe[e.sid].push(e)});let Se=Object.values(xe).map(e=>{let t=[...e].sort((e,t)=>String(e.ts).localeCompare(String(t.ts))),n=t.find(e=>e.t===`session_start`),r=t.filter(e=>e.t===`page_view`).map(e=>e.route),i=new Date(t[0].ts).getTime(),a=new Date(t[t.length-1].ts).getTime(),o=Number.isFinite(i)&&Number.isFinite(a)?Math.max(0,Math.round((a-i)/1e3)):0;return{at:t[0].ts,device:n?.device||``,lang:n?.lang||t[0].lang||``,routes:r,durSecs:o,converted:t.some(e=>e.t===`booking_success`)}}).filter(e=>e.routes.length>0).sort((e,t)=>String(t.at).localeCompare(String(e.at))).slice(0,10),Ce={hero:`inSectionHero`,trust:`inSectionTrust`,"need-picker":`inSectionNeedPicker`,treatments:`inSectionTreatments`,"symptom-guide":`inSectionSymptom`,membership:`inSectionMembership`,gallery:`inSectionGallery`,"first-visit":`inSectionFirstVisit`,sterilisation:`inSectionSterilisation`,doctor:`inSectionDoctor`,faq:`inSectionFaq`,visit:`inSectionVisit`,"treatment-main":`inSectionTreatmentMain`,"doctor-page":`inSectionDoctorPage`,"first-visit-page":`inSectionFirstVisitPage`,"contact-page":`inSectionContactPage`,"book-step1":`inSectionBookStep1`,"book-step2":`inSectionBookStep2`,"book-step3":`inSectionBookStep3`},we=t=>e[Ce[t]]||e.inSectionOther,Te={};p.filter(e=>e.t===`section_time`&&e.section&&Number.isFinite(e.secs)).forEach(e=>{let t=Te[e.section]||{total:0,n:0};t.total+=e.secs,t.n+=1,Te[e.section]=t});let Ee=Object.entries(Te).map(([e,t])=>({label:we(e),value:Math.round(t.total/t.n)})).sort((e,t)=>t.value-e.value).slice(0,8),De=t=>{let n=String(t||``).toLowerCase();return!n||n===`direct`?e.inSourceDirect:n.includes(`google`)?e.inSourceGoogle:n===`justdial`?`Justdial`:n===`instagram`?`Instagram`:n===`facebook`?`Facebook`:n===`whatsapp`?`WhatsApp`:n===`counter`?`Counter QR`:n},Oe={};p.forEach(e=>{e.src&&!Oe[e.sid]&&(Oe[e.sid]=e.src)}),k.forEach(e=>{Oe[e.sid]||(Oe[e.sid]=e.ref||`direct`)});let ke={};Object.values(Oe).forEach(e=>{let t=De(e);ke[t]=(ke[t]||0)+1});let Ae=Object.entries(ke).map(([e,t])=>({label:e,value:t})).sort((e,t)=>t.value-e.value).slice(0,6),je=Object.values(xe).map(e=>fe(e)).filter(e=>e.hot),Me={};je.forEach(e=>{e.topTreatment&&(Me[e.topTreatment]=(Me[e.topTreatment]||0)+1)});let Ne=Object.entries(Me).sort((e,t)=>t[1]-e[1])[0]?.[0]||``,Pe=he(p),W=null;for(let e=1;e<D.length;e+=1){let t=D[e-1].value,n=D[e].value;if(t>0){let r=Math.round((t-n)/t*100);(!W||r>W.dropPct)&&(W={dropPct:r,from:D[e-1].label,to:D[e].label})}}let Fe=(()=>{if(h===0&&g===0)return`${e.inDigestHead}\n${e.inDigestNoData}`;let t=[e.inDigestHead,B(e.inDigestVisits,{n:h,v:g,b:_})];return x[0]&&t.push(B(e.inDigestTopPage,{name:x[0].label})),C[0]&&t.push(B(e.inDigestTopTreatment,{name:C[0].label})),Ee[0]&&t.push(B(e.inDigestTopSection,{name:Ee[0].label,n:Ee[0].value})),Ae[0]&&t.push(B(e.inDigestSource,{name:Ae[0].label})),t.push(B(e.inDigestHot,{n:je.length})),W&&t.push(B(e.inDigestLeak,{n:W.dropPct,from:W.from,to:W.to})),t.join(`
`)})(),Ie=t=>{if(t.t===`scroll_depth`)return B(e.anEvScroll,{n:t.depth??``});if(t.t===`scroll_max`)return B(e.inEvScrollMax,{n:t.depth??``});if(t.t===`section_time`)return`${e.inEvSection} — ${we(t.section)} · ${B(e.anSecs,{n:t.secs??0})}`;let n=Zt[t.t],r=n?e[n]:e.anEvOther;return t.slug?r+=` — ${ee(t.slug)}`:t.t===`page_view`&&t.route?r+=` — ${t.route}`:t.t===`booking_error`&&t.error?r+=` (${t.error})`:t.t===`page_time`&&Number.isFinite(t.secs)?r+=` — ${t.route} · ${B(e.anSecs,{n:t.secs})}`:(t.t===`rage_click`||t.t===`dead_click`)&&t.route&&(r+=` — ${t.route}`),r},Le=e=>{try{return new Date(e.ts).toLocaleTimeString(`en-IN`,{hour:`numeric`,minute:`2-digit`,timeZone:`Asia/Kolkata`})}catch{return``}},Re=[{id:`today`,label:e.anToday},{id:`7d`,label:e.an7Days},{id:`all`,label:e.anAll}];return(0,K.jsxs)(`div`,{className:`space-y-4`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-lg font-bold text-navy`,children:e.anTitle}),(0,K.jsx)(`div`,{className:`flex gap-2`,role:`group`,"aria-label":e.anTitle,children:Re.map(e=>(0,K.jsx)(`button`,{type:`button`,onClick:()=>o(e.id),"aria-pressed":a===e.id,className:`min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold transition-all ${a===e.id?`bg-navy text-ivory`:`bg-white text-navy ring-1 ring-navy/10 hover:bg-cream`}`,children:e.label},e.id))})]}),(0,K.jsx)(`p`,{className:`mt-2 text-sm text-muted`,children:e.anNote}),(0,K.jsxs)(`div`,{className:`mt-5 grid grid-cols-3 gap-3`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:h}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.anVisits})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:g}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.anPageViews})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:_}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.anBookingsDone})]})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.abTitle}),F?(0,K.jsx)(`div`,{className:`mt-4 grid gap-3 sm:grid-cols-2`,children:P.map(t=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`text-sm font-bold text-navy`,children:t.label}),(0,K.jsxs)(`p`,{className:`mt-1 text-sm text-muted`,children:[e.abSessions,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:t.sessions}),` · `,e.abBookings,`:`,` `,(0,K.jsx)(`strong`,{className:`text-navy`,children:t.bookings}),` · `,e.abConversion,`:`,` `,(0,K.jsxs)(`strong`,{className:`text-navy`,children:[t.sessions>0?Math.round(t.bookings/t.sessions*100):0,`%`]})]})]},t.label))}):(0,K.jsx)(`p`,{className:`mt-2 text-sm text-muted`,children:oe?e.abOnNoData:e.abOffNote})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.hlAnalyticsTitle}),ce?(0,K.jsx)(`div`,{className:`mt-4 grid gap-3 sm:grid-cols-2`,children:L.map(t=>(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`text-sm font-bold text-navy`,children:t.label}),(0,K.jsxs)(`p`,{className:`mt-1 text-sm text-muted`,children:[e.abSessions,`: `,(0,K.jsx)(`strong`,{className:`text-navy`,children:t.sessions}),` · `,e.abBookings,`:`,` `,(0,K.jsx)(`strong`,{className:`text-navy`,children:t.bookings}),` · `,e.abConversion,`:`,` `,(0,K.jsxs)(`strong`,{className:`text-navy`,children:[t.sessions>0?Math.round(t.bookings/t.sessions*100):0,`%`]})]})]},t.id))}):(0,K.jsx)(`p`,{className:`mt-2 text-sm text-muted`,children:e.hlAnalyticsNote})]}),r.length===0?(0,K.jsx)(V,{state:`emptyAnalytics`}):(0,K.jsxs)(K.Fragment,{children:[(0,K.jsxs)(`div`,{className:`grid gap-4 lg:grid-cols-2`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anTopPages}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:x.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...x.map(e=>e.value))},e.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anTopTreatments}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:C.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...C.map(e=>e.value))},e.label))})]})]}),(0,K.jsxs)(`div`,{className:`grid gap-4 lg:grid-cols-2`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anCta}),(0,K.jsx)(`div`,{className:`mt-4 space-y-3`,children:w.map(t=>(0,K.jsxs)(`div`,{className:`flex items-center justify-between text-sm`,children:[(0,K.jsx)(`span`,{className:`font-medium text-navy`,children:t.label}),(0,K.jsxs)(`span`,{className:`font-semibold text-tealdark`,children:[t.value,` · `,B(e.anOfVisits,{n:T(t.value)})]})]},t.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anFunnel}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:D.map((t,n)=>(0,K.jsxs)(`div`,{children:[(0,K.jsx)($,{label:t.label,value:t.value,max:O}),n>0&&D[0].value>0&&(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:B(e.anOfStart,{n:Math.round(t.value/D[0].value*100)})})]},t.label))})]})]}),(0,K.jsxs)(`div`,{className:`grid gap-4 lg:grid-cols-3`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anLangSplit}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:M.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...M.map(e=>e.value))},e.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anDeviceSplit}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:te.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...te.map(e=>e.value))},e.label))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anBlogViews}),(0,K.jsx)(`p`,{className:`mt-4 font-sans tabular-nums text-3xl font-bold text-navy`,children:m(`blog_view`)})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anLast7}),(0,K.jsx)(`div`,{className:`mt-5 flex items-end gap-2`,role:`img`,"aria-label":e.anLast7,children:N.map((e,t)=>(0,K.jsxs)(`div`,{className:`flex flex-1 flex-col items-center gap-1`,children:[(0,K.jsx)(`span`,{className:`text-xs font-semibold text-tealdark`,children:e.value}),(0,K.jsx)(`div`,{className:`w-full rounded-t-lg bg-gradient-to-t from-teal to-tealdark`,style:{height:`${ne>0?Math.max(4,Math.round(e.value/ne*90)):4}px`}}),(0,K.jsx)(`span`,{className:`text-xs font-medium text-muted`,children:e.label})]},t))})]}),(0,K.jsxs)(`div`,{className:`grid gap-4 lg:grid-cols-2`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anEngagement}),(0,K.jsxs)(`div`,{className:`mt-4 space-y-3 text-sm`,children:[(0,K.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,K.jsx)(`span`,{className:`font-medium text-navy`,children:e.anAvgTime}),(0,K.jsx)(`span`,{className:`font-semibold text-tealdark`,children:B(e.anSecs,{n:le})})]}),(0,K.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,K.jsx)(`span`,{className:`font-medium text-navy`,children:e.anRageClicks}),(0,K.jsx)(`span`,{className:`font-semibold text-tealdark`,children:de})]}),(0,K.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,K.jsx)(`span`,{className:`font-medium text-navy`,children:e.anDeadClicks}),(0,K.jsx)(`span`,{className:`font-semibold text-tealdark`,children:_e})]})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anExitPages}),(0,K.jsx)(`div`,{className:`mt-4 space-y-4`,children:H.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...H.map(e=>e.value))},e.label))})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.intelTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-sm text-muted`,children:e.intelNote}),(0,K.jsxs)(`div`,{className:`mt-5 grid gap-6 lg:grid-cols-2`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`h4`,{className:`text-sm font-bold text-navy`,children:e.inSectionTime}),(0,K.jsx)(`div`,{className:`mt-3 space-y-3`,children:Ee.map(t=>(0,K.jsx)($,{label:`${t.label} · ${B(e.inAvgSecs,{n:t.value})}`,value:t.value,max:Math.max(0,...Ee.map(e=>e.value))},t.label))})]}),(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`h4`,{className:`text-sm font-bold text-navy`,children:e.inSources}),(0,K.jsx)(`div`,{className:`mt-3 space-y-3`,children:Ae.map(e=>(0,K.jsx)($,{label:e.label,value:e.value,max:Math.max(0,...Ae.map(e=>e.value))},e.label))})]})]}),(0,K.jsxs)(`div`,{className:`mt-6 grid gap-3 sm:grid-cols-3`,children:[(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:je.length}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.inHotTitle}),Ne?(0,K.jsx)(`p`,{className:`mt-1 text-xs font-semibold text-tealdark`,children:B(e.inHotTreatment,{name:ee(Ne)})}):(0,K.jsx)(`p`,{className:`mt-1 text-xs text-muted`,children:e.inHotNone})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:Pe}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.inRepeat})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-cream/70 p-4 text-center ring-1 ring-navy/5`,children:[(0,K.jsx)(`p`,{className:`font-sans tabular-nums text-3xl font-bold text-navy`,children:W?`${W.dropPct}%`:`—`}),(0,K.jsx)(`p`,{className:`mt-1 text-xs font-medium text-muted`,children:e.inFunnelLeak}),W&&(0,K.jsx)(`p`,{className:`mt-1 text-xs font-semibold text-tealdark`,children:B(e.inFunnelLeakLine,{n:W.dropPct,from:W.from,to:W.to})})]})]}),(0,K.jsxs)(`div`,{className:`mt-6 rounded-2xl bg-cream/70 p-4 ring-1 ring-navy/5`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3`,children:[(0,K.jsx)(`h4`,{className:`text-sm font-bold text-navy`,children:e.inDigestTitle}),(0,K.jsx)(`button`,{type:`button`,onClick:async()=>{try{await navigator.clipboard.writeText(Fe),u(!0),setTimeout(()=>u(!1),2500)}catch{}},className:`min-h-[44px] rounded-full bg-navy px-4 py-2 text-sm font-semibold text-ivory`,children:l?e.inDigestCopied:e.inDigestCopy})]}),(0,K.jsx)(`pre`,{className:`mt-3 whitespace-pre-wrap break-words text-sm text-navy`,children:Fe})]})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anJourneys}),(0,K.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5`,children:Se.map((t,n)=>(0,K.jsxs)(`li`,{className:`py-2.5 text-sm`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`text-xs text-muted`,children:Le({ts:t.at})}),t.device&&(0,K.jsx)(`span`,{className:`rounded-full bg-cream px-2 py-0.5 text-xs font-semibold text-navy`,children:t.device===`mobile`?e.anMobile:e.anDesktop}),t.lang&&(0,K.jsx)(`span`,{className:`rounded-full bg-cream px-2 py-0.5 text-xs font-semibold text-navy`,children:t.lang===`hi`?`हिंदी`:`English`}),(0,K.jsx)(`span`,{className:`text-xs text-muted`,children:B(e.anSecs,{n:t.durSecs})}),t.converted&&(0,K.jsx)(`span`,{className:`rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700`,children:e.anConverted})]}),(0,K.jsx)(`p`,{className:`mt-1 break-words text-navy`,children:t.routes.join(` → `)})]},n))})]}),(0,K.jsxs)(`div`,{className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`h3`,{className:`font-sans text-lg font-bold text-navy`,children:e.anRecent}),(0,K.jsx)(`ul`,{className:`mt-3 divide-y divide-navy/5`,children:re.map((e,t)=>(0,K.jsxs)(`li`,{className:`flex items-center justify-between gap-3 py-2 text-sm`,children:[(0,K.jsx)(`span`,{className:`text-navy`,children:Ie(e)}),(0,K.jsx)(`span`,{className:`shrink-0 text-xs text-muted`,children:Le(e)})]},t))})]})]}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>{s?(me(),i([]),c(!1)):c(!0)},className:`min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold transition-colors ${s?`bg-red-600 text-white`:`border border-red-200 text-red-600 hover:bg-red-50`}`,children:s?e.anClearSure:e.anClear})]})}function $t({lt:e,onGoTab:t,className:n=``,dark:r=!1,inputId:i,hideKbd:a=!1}){let[o,s]=(0,G.useState)(``),[c,l]=(0,G.useState)(!1),u=o.trim().toLowerCase(),d=u?F(`patients`).filter(e=>!e.erasedAt&&((e.name||``).toLowerCase().includes(u)||(e.mobile||``).includes(u))).slice(0,5):[],f=u?F(`appointments`).filter(e=>e.date===b()&&![`Cancelled`,`Deleted`].includes(e.status)&&((e.name||``).toLowerCase().includes(u)||(e.mobile||``).includes(u)||(e.treatment||``).toLowerCase().includes(u))).slice(0,5):[],p=e=>{s(``),l(!1),t(e)};return(0,K.jsxs)(`div`,{className:`relative ${n}`,children:[(0,K.jsx)(`input`,{id:i,type:`search`,value:o,onChange:e=>{s(e.target.value),l(!0)},onFocus:()=>l(!0),onBlur:()=>setTimeout(()=>l(!1),200),placeholder:e.admSearchPlaceholder,"aria-label":e.admSearchPlaceholder,className:r?`w-full rounded-full border border-white/15 bg-white/10 px-4 py-2.5 pr-12 text-sm text-ivory outline-none transition-colors placeholder:text-ivory/50 focus:border-teal focus:bg-white/15`:Q}),r&&!a&&(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-white/10 px-1.5 py-0.5 text-xs font-bold text-ivory/70`,children:`⌘K`}),c&&u&&(0,K.jsxs)(`div`,{className:`pop-in absolute inset-x-0 top-full z-50 mt-2 max-h-[60dvh] overflow-y-auto rounded-2xl border border-navy/10 bg-white p-2 shadow-lift`,children:[d.length===0&&f.length===0&&(0,K.jsx)(`p`,{className:`px-3 py-2 text-sm text-muted`,children:e.admSearchNone}),d.length>0&&(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`p`,{className:`px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-[0.12em] text-muted`,children:e.admSearchPatients}),d.map(e=>(0,K.jsxs)(`button`,{type:`button`,onClick:()=>p(`Patients`),className:`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-navy hover:bg-cream`,children:[(0,K.jsx)(`span`,{className:`min-w-0 truncate`,children:e.name||e.mobile}),(0,K.jsx)(`span`,{className:`shrink-0 text-xs text-muted`,children:e.mobile})]},e.id))]}),f.length>0&&(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`p`,{className:`px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-[0.12em] text-muted`,children:e.admSearchToday}),f.map(e=>(0,K.jsxs)(`button`,{type:`button`,onClick:()=>p(`Bookings`),className:`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-navy hover:bg-cream`,children:[(0,K.jsxs)(`span`,{className:`min-w-0 truncate`,children:[e.slot,` · `,e.name||e.mobile]}),(0,K.jsx)(`span`,{className:`shrink-0 text-xs text-muted`,children:e.treatment})]},e.id))]})]})]})}function en(){let{t:e,lang:t}=z(),[n,r]=(0,G.useState)(()=>Y(`shivaaye_admin`)===`1`),[i,a]=(0,G.useState)(``),[c,l]=(0,G.useState)(``),[u,d]=(0,G.useState)(!1),[f,p]=(0,G.useState)(!1),[m,h]=(0,G.useState)(``),[g,_]=(0,G.useState)(()=>{let e=Y(`shivaaye_admin_tab`);return Ot.includes(e)?e:`Today`}),[v,b]=(0,G.useState)(()=>Y(`shivaaye_admin_role`)||`admin`),x=e=>{_(e),X(`shivaaye_admin_tab`,e)},{featureOn:ee}=U(),S=ee(`staffAuth`),w=(Nt[v]||Ot).filter(e=>{let t=kt[e];return!t||ee(t)}),T=w.includes(g)?g:`Today`;(0,G.useEffect)(()=>{window.scrollTo(0,0)},[T]);let{clinic:D}=U(),O=At.map(e=>({labelKey:e.labelKey,tabs:e.tabs.filter(e=>w.includes(e))})).filter(e=>e.tabs.length>0),k=new Set(O.flatMap(e=>e.tabs)),A=w.filter(e=>!k.has(e));A.length&&O.length&&O[O.length-1].tabs.push(...A);let[M,te]=(0,G.useState)(()=>{try{return localStorage.getItem(`shivaaye_admin_dock_collapsed`)===`1`}catch{return!1}}),re=()=>{te(e=>{try{localStorage.setItem(`shivaaye_admin_dock_collapsed`,e?`0`:`1`)}catch{}return!e})},[ie,ae]=(0,G.useState)(!1),[oe,se]=(0,G.useState)(!1),L=(0,G.useRef)(null),ce=(0,G.useRef)(null),R=()=>{se(!0),setTimeout(()=>{ae(!1),se(!1)},160)},le=e=>{x(e),R()};(0,G.useEffect)(()=>{if(!ie)return;let e=e=>{e.key===`Escape`&&(R(),L.current?.focus())};window.addEventListener(`keydown`,e);let t=document.body.style.overflow;return document.body.style.overflow=`hidden`,ce.current?.focus(),()=>{window.removeEventListener(`keydown`,e),document.body.style.overflow=t}},[ie]);let[ue,de]=(0,G.useState)(0),[fe,pe]=(0,G.useState)(0),[me,he]=(0,G.useState)(``),ge=(0,G.useRef)(null),_e=(0,G.useRef)(null);(0,G.useEffect)(()=>{if(!n)return;ge.current===null&&(ge.current=new Set(N().map(e=>e.id)));let t=()=>{let t=N().filter(e=>!ge.current.has(e.id));t.forEach(e=>ge.current.add(e.id));let n=t.filter(e=>e.status!==`Cancelled`);if(n.length&&T!==`Bookings`){pe(e=>e+n.length);let t=n[n.length-1];he(B(e.ntNewBooking,{name:t.name||``,date:t.date||``,slot:t.slot||``})),clearTimeout(_e.current),_e.current=setTimeout(()=>he(``),5e3)}};return window.addEventListener(P,t),window.addEventListener(`storage`,t),()=>{window.removeEventListener(P,t),window.removeEventListener(`storage`,t)}},[n,T,e]),(0,G.useEffect)(()=>{T===`Bookings`&&pe(0)},[T]);let[ve,ye]=(0,G.useState)(()=>o());(0,G.useEffect)(()=>{if(!n)return;let e=()=>ye(o());e(),window.addEventListener(I,e),window.addEventListener(`storage`,e),window.addEventListener(`focus`,e);let t=setInterval(e,1e4);return()=>{window.removeEventListener(I,e),window.removeEventListener(`storage`,e),window.removeEventListener(`focus`,e),clearInterval(t)}},[n,T]),(0,G.useEffect)(()=>{if(!n)return;let e=document.querySelector(`header`);if(!e){document.documentElement.style.setProperty(`--header-h`,`0px`);return}let t=()=>{let t=Math.round(e.getBoundingClientRect().height);t>0&&document.documentElement.style.setProperty(`--header-h`,`${t}px`)};t();let r=typeof ResizeObserver<`u`?new ResizeObserver(t):null;return r&&r.observe(e),window.addEventListener(`resize`,t),()=>{r&&r.disconnect(),window.removeEventListener(`resize`,t)}},[n]),(0,G.useEffect)(()=>{if(!n)return;let e=()=>de(N().filter(e=>e.portalRequest&&e.status!==`Cancelled`).length);return e(),window.addEventListener(P,e),window.addEventListener(`storage`,e),()=>{window.removeEventListener(P,e),window.removeEventListener(`storage`,e)}},[n]);let[V,be]=(0,G.useState)(0);(0,G.useEffect)(()=>{if(!n)return;let e=()=>be(F(`message_queue`).filter(e=>e.status===`PENDING_META`).length);return e(),window.addEventListener(I,e),window.addEventListener(`storage`,e),()=>{window.removeEventListener(I,e),window.removeEventListener(`storage`,e)}},[n]),(0,G.useEffect)(()=>{if(!n)return;let e=e=>{(e.metaKey||e.ctrlKey)&&String(e.key).toLowerCase()===`k`&&(e.preventDefault(),M?(re(),setTimeout(()=>document.getElementById(`admin-dock-search`)?.focus(),60)):document.getElementById(`admin-dock-search`)?.focus())};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[n,M]);let[H,Se]=(0,G.useState)(()=>Number(Y(`shivaaye_admin_attempts`))||0),[we,Ee]=(0,G.useState)(()=>Number(Y(`shivaaye_admin_lock_until`))||0);(0,G.useEffect)(()=>{X(`shivaaye_admin_attempts`,H)},[H]),(0,G.useEffect)(()=>{X(`shivaaye_admin_lock_until`,we)},[we]);let[De,Oe]=(0,G.useState)(()=>Date.now()),ke=we>De,Ae=Math.max(0,Math.ceil((we-De)/1e3));(0,G.useEffect)(()=>{if(!ke)return;let e=setInterval(()=>Oe(Date.now()),500);return()=>clearInterval(e)},[ke]),(0,G.useEffect)(()=>{if(!S||!n||!ne())return;let e=!0;return y().then(t=>{e&&!t.ok&&(C().catch(()=>{}),Rt(`shivaaye_admin`),Rt(`shivaaye_admin_role`),Rt(`shivaaye_staff_name`),r(!1))}).catch(()=>{}),()=>{e=!1}},[S,n]);async function je(t){if(t.preventDefault(),ke||u)return;if(S){d(!0);let t=await j(c,i).catch(()=>({ok:!1,error:`network`}));if(d(!1),t.ok){let e=Mt.includes(t.role)?t.role:Mt.includes(v)?v:`reception`;X(`shivaaye_admin`,`1`),X(`shivaaye_admin_role`,e),X(`shivaaye_staff_name`,t.email||``),b(e),r(!0),h(``),Se(0);return}let n=H+1;n>=3?(Ee(Date.now()+3e4),Oe(Date.now()),Se(0),h(`Too many wrong tries. Wait 30 seconds and try again.`)):(Se(n),h(t.error===`invalid_credentials`?e.saErrInvalid:t.error===`not_configured`?e.saErrConfig:e.saErrGeneric));return}let n=s(i);if(n)X(`shivaaye_admin`,`1`),X(`shivaaye_admin_role`,Mt.includes(n.role)?n.role:`reception`),X(`shivaaye_staff_name`,n.name||``),b(Mt.includes(n.role)?n.role:`reception`),r(!0),h(``),Se(0);else if(i===Et)X(`shivaaye_admin`,`1`),X(`shivaaye_admin_role`,Mt.includes(v)?v:`admin`),Rt(`shivaaye_staff_name`),r(!0),h(``),Se(0);else{let e=H+1;e>=3?(Ee(Date.now()+3e4),Oe(Date.now()),Se(0),h(`Too many wrong tries. Wait 30 seconds and try again.`)):(Se(e),h(`Wrong password.`))}}function Me(){C().catch(()=>{}),Rt(`shivaaye_admin`),Rt(`shivaaye_admin_role`),Rt(`shivaaye_staff_name`),a(``),h(``),r(!1)}return n?(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(Te,{title:`Admin — Shivaaye Dental Hospital`,description:`Clinic admin panel.`}),(0,K.jsxs)(`section`,{className:`mx-auto max-w-[1440px] lg:px-6`,children:[(0,K.jsxs)(`div`,{className:`lg:flex lg:items-start lg:gap-6`,children:[(0,K.jsxs)(`aside`,{className:`dock-slide sticky top-[calc(var(--header-h,109px)+12px)] my-3 ml-3 hidden h-[calc(100dvh-var(--header-h,109px)-24px)] ${M?`w-[76px]`:`w-[248px]`} shrink-0 flex-col overflow-y-auto rounded-3xl bg-gradient-to-b from-navy to-navydeep text-ivory shadow-lift lg:flex`,children:[(0,K.jsxs)(`div`,{className:`flex items-start ${M?`flex-col items-center gap-2 px-2`:`justify-between px-5`} pb-2 pt-6`,children:[M?(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`flex h-10 w-10 items-center justify-center rounded-full bg-gold/90 font-sans text-base font-bold text-navydeep`,children:(D.name||`S`).trim().charAt(0).toUpperCase()}):(0,K.jsxs)(`div`,{className:`min-w-0`,children:[(0,K.jsx)(`p`,{className:`font-sans text-lg font-bold leading-tight`,children:D.name}),(0,K.jsx)(`p`,{className:`mt-0.5 text-xs text-ivory/60`,children:`Clinic Admin`})]}),(0,K.jsx)(`button`,{type:`button`,onClick:re,"aria-label":M?`Expand sidebar`:`Collapse sidebar`,"aria-expanded":!M,className:`btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-ivory transition-colors hover:bg-white/15`,children:(0,K.jsx)(`svg`,{width:`16`,height:`16`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,className:M?`rotate-180`:``,children:(0,K.jsx)(`path`,{d:`m15 18-6-6 6-6`})})})]}),(0,K.jsx)(`div`,{className:`px-3 pb-1 pt-2`,children:M?(0,K.jsx)(`button`,{type:`button`,onClick:()=>{re(),setTimeout(()=>document.getElementById(`admin-dock-search`)?.focus(),60)},"aria-label":`Search`,className:`btn-press mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-ivory transition-colors hover:bg-white/15`,children:(0,K.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,"aria-hidden":`true`,children:[(0,K.jsx)(`circle`,{cx:`11`,cy:`11`,r:`7`}),(0,K.jsx)(`path`,{d:`m21 21-4.3-4.3`})]})}):(0,K.jsx)($t,{lt:e,onGoTab:x,dark:!0,inputId:`admin-dock-search`})}),(0,K.jsx)(`nav`,{className:`flex-1 px-3 py-3`,role:`tablist`,"aria-label":`Admin sections`,onKeyDown:e=>{if(![`ArrowRight`,`ArrowLeft`,`ArrowDown`,`ArrowUp`,`Home`,`End`].includes(e.key))return;e.preventDefault();let t=w.indexOf(T),n=e.key===`Home`?0:e.key===`End`?w.length-1:(t+(e.key===`ArrowRight`||e.key===`ArrowDown`?1:-1)+w.length)%w.length;x(w[n]),requestAnimationFrame(()=>document.getElementById(`admin-tab-${w[n].replace(/\s+/g,`-`)}`)?.focus())},children:O.map(t=>(0,K.jsxs)(`div`,{className:`mb-4`,children:[M?(0,K.jsx)(`div`,{"aria-hidden":`true`,className:`mx-auto mb-2 h-px w-8 bg-white/15`}):(0,K.jsx)(`p`,{className:`px-2 pb-1.5 text-xs font-bold uppercase tracking-[0.12em] text-goldlight/80`,children:e[t.labelKey]}),t.tabs.map(t=>(0,K.jsxs)(`button`,{type:`button`,role:`tab`,id:`admin-tab-${t.replace(/\s+/g,`-`)}`,"aria-selected":T===t,"aria-controls":`admin-panel`,"aria-label":M?J[t]?e[J[t]]:t:void 0,title:M?J[t]?e[J[t]]:t:void 0,tabIndex:T===t?0:-1,onClick:()=>x(t),className:`btn-press relative flex min-h-[44px] w-full items-center gap-2 rounded-full ${M?`justify-center px-0 py-2`:`px-3.5 py-2 text-left`} text-sm font-semibold transition-colors ${T===t?`bg-ivory text-navy shadow`:`text-ivory/75 hover:bg-white/5 hover:text-ivory`}`,children:[M?(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`font-sans text-[13px] font-bold tracking-wide`,children:jt[t]||t.slice(0,2)}):(0,K.jsx)(`span`,{className:`min-w-0 flex-1 truncate`,children:J[t]?e[J[t]]:t}),t===`Today`&&ue>0&&(0,K.jsx)(`span`,{className:`${M?`absolute -right-0.5 -top-0.5 px-1 py-px text-xs`:`px-1.5 py-0.5 text-xs`} shrink-0 rounded-full bg-red-600 font-bold text-white`,children:ue}),t===`Bookings`&&fe>0&&(0,K.jsx)(`span`,{className:`${M?`absolute -right-0.5 -top-0.5 px-1 py-px text-xs`:`px-1.5 py-0.5 text-xs`} shrink-0 rounded-full bg-red-600 font-bold text-white`,children:fe}),t===`Inbox`&&V>0&&(0,K.jsx)(`span`,{className:`${M?`absolute -right-0.5 -top-0.5 px-1 py-px text-xs`:`px-1.5 py-0.5 text-xs`} shrink-0 rounded-full bg-red-600 font-bold text-white`,children:V})]},t))]},t.labelKey))}),(0,K.jsxs)(`div`,{className:`border-t border-white/10 ${M?`px-2 py-4`:`px-4 py-4`}`,children:[(0,K.jsxs)(`div`,{className:`flex ${M?`flex-col items-center gap-2`:`items-center gap-2.5`}`,children:[(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold/90 font-sans text-base font-bold text-navydeep`,children:(Y(`shivaaye_staff_name`)||`A`).trim().charAt(0).toUpperCase()}),!M&&(0,K.jsxs)(`span`,{className:`min-w-0 flex-1`,children:[(0,K.jsx)(`span`,{className:`block truncate text-sm font-bold text-ivory`,children:Y(`shivaaye_staff_name`)||`Admin`}),(0,K.jsx)(`span`,{className:`block text-xs text-ivory/60`,children:v===`doctor`?e.osRoleDoctor:v===`reception`?e.osRoleReception:e.osRoleAdmin})]}),(0,K.jsxs)(`button`,{type:`button`,onClick:()=>x(`Inbox`),"aria-label":`${e.inTab}${V>0?` (${V})`:``}`,className:`btn-press relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-ivory transition-colors hover:bg-white/15`,children:[(0,K.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,children:[(0,K.jsx)(`path`,{d:`M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9`}),(0,K.jsx)(`path`,{d:`M10.3 21a1.94 1.94 0 0 0 3.4 0`})]}),V>0&&(0,K.jsx)(`span`,{className:`absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 py-px text-xs font-bold text-white`,children:V})]})]}),M?(0,K.jsx)(`button`,{type:`button`,onClick:Me,"aria-label":`Logout`,title:`Logout`,className:`btn-press mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-full border border-red-300/50 text-red-200 transition-colors hover:bg-red-500/10`,children:(0,K.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,children:[(0,K.jsx)(`path`,{d:`M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4`}),(0,K.jsx)(`path`,{d:`m16 17 5-5-5-5`}),(0,K.jsx)(`path`,{d:`M21 12H9`})]})}):(0,K.jsx)(`button`,{type:`button`,onClick:Me,className:`btn-press mt-3 min-h-[44px] w-full rounded-full border border-red-300/50 px-4 py-2 text-sm font-semibold text-red-200 transition-colors hover:bg-red-500/10`,children:`Logout`})]})]}),(0,K.jsxs)(`div`,{className:`min-w-0 flex-1 px-4 pb-10 pt-6 lg:px-0 lg:pb-10 lg:pt-8`,children:[(0,K.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-3 lg:hidden`,children:[(0,K.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,K.jsxs)(`button`,{type:`button`,ref:L,onClick:()=>ae(!0),"aria-label":`Open admin menu`,"aria-haspopup":`dialog`,"aria-expanded":ie,className:`btn-press relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-navy shadow-card ring-1 ring-navy/10`,children:[(0,K.jsx)(`svg`,{width:`20`,height:`20`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,"aria-hidden":`true`,children:(0,K.jsx)(`path`,{d:`M4 6h16M4 12h16M4 18h16`})}),(fe>0||V>0||ue>0)&&(0,K.jsx)(`span`,{className:`absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 py-px text-xs font-bold text-white`,children:fe+V+ue})]}),(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`h1`,{className:`font-sans text-2xl font-bold leading-tight text-navy`,children:`Clinic Admin`}),(0,K.jsx)(`p`,{className:`text-xs font-semibold text-muted`,children:J[T]?e[J[T]]:T})]})]}),(0,K.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,K.jsxs)(`span`,{className:`rounded-full bg-teal/10 px-3 py-1.5 text-xs font-bold text-tealdark`,children:[Y(`shivaaye_staff_name`)?`${Y(`shivaaye_staff_name`)} · `:``,v===`doctor`?e.osRoleDoctor:v===`reception`?e.osRoleReception:e.osRoleAdmin]}),(0,K.jsx)(`button`,{type:`button`,onClick:Me,className:`min-h-[44px] rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50`,children:`Logout`})]})]}),(0,K.jsxs)(`div`,{className:`hidden items-center justify-between gap-4 lg:flex`,children:[(0,K.jsx)(`h2`,{className:`font-sans text-3xl font-bold text-navy`,children:J[T]?e[J[T]]:T}),(0,K.jsxs)(`div`,{className:`flex shrink-0 items-center gap-2`,children:[(0,K.jsx)(`span`,{className:`rounded-full bg-white px-3.5 py-2 text-xs font-bold tabular-nums text-muted shadow-card ring-1 ring-navy/10`,children:new Date().toLocaleDateString(t===`hi`?`hi-IN`:`en-IN`,{weekday:`short`,day:`numeric`,month:`short`,year:`numeric`,timeZone:`Asia/Kolkata`})}),(0,K.jsxs)(`button`,{type:`button`,onClick:()=>x(`Inbox`),"aria-label":`${e.inTab}${V>0?` (${V})`:``}`,className:`btn-press relative flex h-11 w-11 items-center justify-center rounded-full bg-white text-navy shadow-card ring-1 ring-navy/10 transition-colors hover:bg-cream`,children:[(0,K.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,children:[(0,K.jsx)(`path`,{d:`M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9`}),(0,K.jsx)(`path`,{d:`M10.3 21a1.94 1.94 0 0 0 3.4 0`})]}),V>0&&(0,K.jsx)(`span`,{className:`absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 py-px text-xs font-bold text-white`,children:V})]})]})]}),ve.length>0&&(0,K.jsxs)(`div`,{role:`alert`,className:`mt-4 rounded-2xl border border-red-200 bg-red-50 p-4`,children:[(0,K.jsx)(`p`,{className:`text-sm font-bold text-red-700`,children:e.osDataProblemTitle}),(0,K.jsx)(`p`,{className:`mt-1 text-sm text-red-700`,children:B(e.osDataProblemBody,{list:ve.join(`, `)})}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>{E(),ye([])},className:`mt-2 min-h-[44px] rounded-full border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100`,children:e.osDataProblemDismiss})]}),(0,K.jsx)(`div`,{className:`mt-5 lg:mt-6`,role:`tabpanel`,id:`admin-panel`,"aria-labelledby":`admin-tab-${T.replace(/\s+/g,`-`)}`,children:(0,K.jsxs)(G.Suspense,{fallback:(0,K.jsxs)(`div`,{role:`status`,"aria-label":e.stLoading,className:`rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`span`,{className:`sr-only`,children:e.stLoading}),(0,K.jsx)(Ce,{rows:4})]}),children:[T===`Today`&&(0,K.jsx)(nt,{onGoTab:x}),T===`Calendar`&&(0,K.jsx)(lt,{onGoTab:x}),T===`Bookings`&&(0,K.jsx)(Ht,{}),T===`Patients`&&(0,K.jsx)(rt,{role:v}),T===`Billing`&&(0,K.jsx)(it,{}),T===`EMI`&&(0,K.jsx)(bt,{}),T===`Membership`&&(0,K.jsx)(yt,{}),T===`Lab`&&(0,K.jsx)(at,{}),T===`Aligner`&&(0,K.jsx)(xt,{}),T===`Inventory`&&(0,K.jsx)(ut,{}),T===`Sterilisation`&&(0,K.jsx)(dt,{}),T===`Licences`&&(0,K.jsx)(mt,{}),T===`Money`&&v===`admin`&&(0,K.jsx)(ot,{}),T===`Automation`&&(0,K.jsx)(st,{}),T===`Bot`&&(0,K.jsx)(pt,{}),T===`Inbox`&&(0,K.jsx)(Ct,{onGoTab:x}),T===`Teleconsult`&&(0,K.jsx)(St,{}),T===`Google Profile`&&(0,K.jsx)(ft,{}),T===`Growth`&&(0,K.jsx)(ht,{}),T===`Social`&&(0,K.jsx)(gt,{}),T===`Education`&&(0,K.jsx)(wt,{}),T===`Operations`&&(0,K.jsx)(_t,{}),T===`Staff`&&(0,K.jsx)(vt,{}),T===`Treatments`&&(0,K.jsx)(Ut,{}),T===`Blog`&&(0,K.jsx)(Wt,{}),T===`Compliance`&&(0,K.jsx)(Tt,{}),T===`Settings`&&(0,K.jsx)(Yt,{}),T===`Stats`&&(0,K.jsx)(Xt,{}),T===`Analytics`&&(0,K.jsx)(Qt,{}),T===`Audit`&&(0,K.jsx)(ct,{})]})})]})]}),ie&&(0,K.jsxs)(`div`,{className:`fixed inset-0 z-50 lg:hidden`,children:[(0,K.jsx)(`button`,{type:`button`,"aria-label":e.osClose,onClick:()=>{R(),L.current?.focus()},className:`backdrop-in absolute inset-0 h-full w-full cursor-default bg-navy/50`}),(0,K.jsxs)(`div`,{role:`dialog`,"aria-modal":`true`,"data-admin-drawer":!0,"aria-label":e.admAllSections,className:`${oe?`drawer-out-left`:`drawer-in-left`} absolute inset-y-0 left-0 flex w-[300px] max-w-[85vw] flex-col overflow-y-auto rounded-r-3xl bg-gradient-to-b from-navy to-navydeep text-ivory shadow-lift`,children:[(0,K.jsxs)(`div`,{className:`flex items-start justify-between gap-3 px-5 pb-2 pt-6`,children:[(0,K.jsxs)(`div`,{children:[(0,K.jsx)(`p`,{className:`font-sans text-xl font-bold leading-tight`,children:D.name}),(0,K.jsx)(`p`,{className:`mt-0.5 text-xs text-ivory/60`,children:`Clinic Admin`})]}),(0,K.jsx)(`button`,{type:`button`,ref:ce,onClick:()=>{R(),L.current?.focus()},"aria-label":e.osClose,className:`btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-ivory transition-colors hover:bg-white/15`,children:(0,K.jsx)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,"aria-hidden":`true`,children:(0,K.jsx)(`path`,{d:`M18 6 6 18M6 6l12 12`})})})]}),(0,K.jsx)(`div`,{className:`px-3 pb-1 pt-2`,children:(0,K.jsx)($t,{lt:e,onGoTab:le,dark:!0,hideKbd:!0,inputId:`admin-drawer-search`})}),(0,K.jsx)(`nav`,{className:`flex-1 px-3 py-3`,"aria-label":`Admin sections`,children:O.map(t=>(0,K.jsxs)(`div`,{className:`mb-4`,children:[(0,K.jsx)(`p`,{className:`px-2 pb-1.5 text-xs font-bold uppercase tracking-[0.12em] text-goldlight/80`,children:e[t.labelKey]}),t.tabs.map(t=>(0,K.jsxs)(`button`,{type:`button`,onClick:()=>le(t),"aria-current":T===t?`page`:void 0,className:`btn-press relative flex min-h-[48px] w-full items-center gap-2 rounded-full px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${T===t?`bg-ivory text-navy shadow`:`text-ivory/75 hover:bg-white/5 hover:text-ivory`}`,children:[(0,K.jsx)(`span`,{className:`min-w-0 flex-1 truncate`,children:J[t]?e[J[t]]:t}),t===`Today`&&ue>0&&(0,K.jsx)(`span`,{className:`shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white`,children:ue}),t===`Bookings`&&fe>0&&(0,K.jsx)(`span`,{className:`shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white`,children:fe}),t===`Inbox`&&V>0&&(0,K.jsx)(`span`,{className:`shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white`,children:V})]},t))]},t.labelKey))}),(0,K.jsxs)(`div`,{className:`border-t border-white/10 px-4 py-4`,children:[(0,K.jsxs)(`div`,{className:`flex items-center gap-2.5`,children:[(0,K.jsx)(`span`,{"aria-hidden":`true`,className:`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold/90 font-sans text-base font-bold text-navydeep`,children:(Y(`shivaaye_staff_name`)||`A`).trim().charAt(0).toUpperCase()}),(0,K.jsxs)(`span`,{className:`min-w-0 flex-1`,children:[(0,K.jsx)(`span`,{className:`block truncate text-sm font-bold text-ivory`,children:Y(`shivaaye_staff_name`)||`Admin`}),(0,K.jsx)(`span`,{className:`block text-xs text-ivory/60`,children:v===`doctor`?e.osRoleDoctor:v===`reception`?e.osRoleReception:e.osRoleAdmin})]}),(0,K.jsxs)(`button`,{type:`button`,onClick:()=>le(`Inbox`),"aria-label":`${e.inTab}${V>0?` (${V})`:``}`,className:`btn-press relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-ivory transition-colors hover:bg-white/15`,children:[(0,K.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,children:[(0,K.jsx)(`path`,{d:`M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9`}),(0,K.jsx)(`path`,{d:`M10.3 21a1.94 1.94 0 0 0 3.4 0`})]}),V>0&&(0,K.jsx)(`span`,{className:`absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 py-px text-xs font-bold text-white`,children:V})]})]}),(0,K.jsx)(`button`,{type:`button`,onClick:Me,className:`btn-press mt-3 min-h-[48px] w-full rounded-full border border-red-300/50 px-4 py-2.5 text-sm font-semibold text-red-200 transition-colors hover:bg-red-500/10`,children:`Logout`})]})]})]})]}),(0,K.jsx)(Vt,{text:me})]}):(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(Te,{title:`Admin Login — Shivaaye Dental Hospital`,description:`Clinic admin login.`}),(0,K.jsx)(`section`,{className:`mx-auto flex min-h-[62dvh] max-w-sm items-center px-4 py-8`,children:(0,K.jsxs)(`form`,{onSubmit:je,className:`w-full rounded-2xl bg-white p-7 shadow-card ring-1 ring-navy/5`,children:[(0,K.jsx)(`span`,{className:`mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-navy/5 text-navy ring-1 ring-navy/10`,children:(0,K.jsx)(xe,{name:`lock`,className:`h-6 w-6`})}),(0,K.jsx)(`h1`,{className:`mt-3 text-center font-sans text-3xl font-bold text-navy`,children:`Staff Login`}),(0,K.jsx)(`p`,{className:`mt-1 text-center text-xs text-muted`,children:`Shivaaye Dental Hospital`}),(0,K.jsx)(`label`,{htmlFor:`admin-role`,className:`mb-1 mt-5 block text-xs font-semibold text-muted`,children:e.osRole}),(0,K.jsxs)(`select`,{id:`admin-role`,value:v,onChange:e=>b(e.target.value),className:Q,children:[(0,K.jsx)(`option`,{value:`admin`,children:e.osRoleAdmin}),(0,K.jsx)(`option`,{value:`doctor`,children:e.osRoleDoctor}),(0,K.jsx)(`option`,{value:`reception`,children:e.osRoleReception})]}),S&&(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`label`,{htmlFor:`admin-email`,className:`mb-1 mt-4 block text-xs font-semibold text-muted`,children:e.saEmail}),(0,K.jsx)(`input`,{id:`admin-email`,type:`email`,value:c,onChange:e=>l(e.target.value),className:Q,autoComplete:`username`,autoFocus:!0})]}),(0,K.jsx)(`label`,{htmlFor:`admin-pw`,className:`mb-1 mt-4 block text-xs font-semibold text-muted`,children:`Password`}),(0,K.jsxs)(`div`,{className:`relative`,children:[(0,K.jsx)(`input`,{id:`admin-pw`,type:f?`text`:`password`,value:i,onChange:e=>a(e.target.value),className:`${Q} pr-20`,autoComplete:`current-password`,"aria-invalid":!!m,"aria-describedby":m?`admin-pw-err`:void 0,autoFocus:!S}),(0,K.jsx)(`button`,{type:`button`,onClick:()=>p(e=>!e),className:`absolute right-1 top-1/2 flex min-h-[44px] -translate-y-1/2 items-center rounded-full px-3 text-xs font-semibold text-tealdark hover:bg-teal/10`,"aria-label":f?`Hide password`:`Show password`,children:f?`Hide`:`Show`})]}),m&&(0,K.jsx)(`p`,{id:`admin-pw-err`,role:`alert`,className:`mt-2 text-sm font-medium text-red-600`,children:m}),S?(0,K.jsx)(`p`,{className:`mt-3 text-center text-xs text-muted`,children:e.saLoginNote}):(0,K.jsxs)(K.Fragment,{children:[(0,K.jsx)(`p`,{className:`mt-3 text-center text-xs text-muted`,children:e.stfLoginAs}),(0,K.jsx)(`p`,{className:`mt-1 text-center text-xs text-muted`,children:e.osDemoLoginNote})]}),(0,K.jsx)(`button`,{type:`submit`,disabled:ke||u,className:`mt-4 min-h-[48px] w-full rounded-full bg-navy px-5 py-3 text-sm font-bold text-ivory transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60`,children:ke?`Wait ${Ae}s`:u?e.saSigningIn:S?e.saSignIn:`Login`})]})})]})}function tn(){return(0,K.jsx)(de,{children:(0,K.jsx)(en,{})})}export{tn as default};