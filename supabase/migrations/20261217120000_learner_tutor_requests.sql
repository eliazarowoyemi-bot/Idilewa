-- Learner-initiated tutor requests with guardian approval, plus directory listing.

alter table public.profiles
  add column if not exists tutor_directory_listed boolean not null default true;

comment on column public.profiles.tutor_directory_listed is
  'Educators set this to false to hide their profile from the learner tutor directory.';

create index if not exists profiles_tutor_directory_idx
  on public.profiles (role)
  where role in ('educator', 'tutor');

alter table public.educator_connection_requests
  add column if not exists initiated_by text not null default 'educator',
  add column if not exists learner_message text,
  add column if not exists guardian_email text,
  add column if not exists guardian_token_hash text,
  add column if not exists guardian_notified_at timestamptz,
  add column if not exists guardian_approved_at timestamptz;

-- Learner-initiated rows start without a guardian access token or request.
alter table public.educator_connection_requests
  alter column approval_token_hash drop not null,
  alter column guardian_request_id drop not null;

alter table public.educator_connection_requests
  drop constraint if exists educator_connection_requests_initiated_by_check,
  add constraint educator_connection_requests_initiated_by_check
    check (initiated_by in ('educator', 'learner', 'parent'));

alter table public.educator_connection_requests
  drop constraint if exists educator_connection_requests_status_check,
  add constraint educator_connection_requests_status_check
    check (status in ('pending_guardian', 'pending', 'approved', 'declined', 'withdrawn', 'expired'));

alter table public.educator_connection_requests
  drop constraint if exists educator_connection_requests_learner_message_check,
  add constraint educator_connection_requests_learner_message_check
    check (learner_message is null or char_length(learner_message) <= 500);

-- One open request per learner and tutor pair.
create unique index if not exists educator_connection_requests_open_pair_idx
  on public.educator_connection_requests (child_id, educator_id)
  where status in ('pending_guardian', 'pending', 'approved');

create index if not exists educator_connection_requests_child_status_idx
  on public.educator_connection_requests (child_id, status, created_at desc);

-- Learner requests wait for the guardian, so they are undecided like 'pending'.
alter table public.educator_connection_requests
  drop constraint if exists educator_connection_requests_check1,
  add constraint educator_connection_requests_check1
    check (
      (status in ('pending_guardian', 'pending') and decided_at is null)
      or (status not in ('pending_guardian', 'pending') and decided_at is not null)
    );

-- Superseded by educator_connection_requests_open_pair_idx, which also covers pending_guardian.
drop index if exists public.educator_connection_active_pair_idx;
