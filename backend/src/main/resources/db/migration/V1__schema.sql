-- People who log in. Never deleted, only deactivated, so history keeps its names.
create table app_user (
    id            bigserial primary key,
    username      varchar(60)  not null unique,
    display_name  varchar(120) not null,
    password_hash varchar(100) not null,
    role          varchar(20)  not null check (role in ('ENGINEER', 'LEAD', 'ADMIN')),
    active        boolean      not null default true,
    created_at    timestamptz  not null default now()
);

-- Refresh tokens are stored as SHA-256 hashes. A family groups one login's rotations,
-- so reuse of an old token can revoke the whole family.
create table refresh_token (
    id             bigserial primary key,
    user_id        bigint      not null references app_user (id),
    token_hash     char(64)    not null unique,
    family_id      uuid        not null,
    expires_at     timestamptz not null,
    revoked_at     timestamptz,
    replaced_by_id bigint references refresh_token (id),
    created_at     timestamptz not null default now()
);
create index refresh_token_family_idx on refresh_token (family_id);

create table license (
    id                 bigserial primary key,
    code               varchar(40)  not null unique,
    name               varchar(120) not null,
    seats              integer check (seats is null or seats > 0),
    calendar           varchar(10)  not null default 'OFFICE' check (calendar in ('OFFICE', 'ALWAYS')),
    reminder_hours     integer      not null default 4 check (reminder_hours > 0),
    auto_release_hours integer      not null default 5 check (auto_release_hours > 0),
    max_run_hours      integer check (max_run_hours is null or max_run_hours > 0),
    active             boolean      not null default true,
    discovered         boolean      not null default false
);

-- Someone holding a seat. ended_at is null while the seat is held.
create table license_session (
    id           bigserial primary key,
    license_id   bigint       not null references license (id),
    user_id      bigint       not null references app_user (id),
    pump         varchar(120) not null,
    stage        varchar(80)  not null,
    started_at   timestamptz  not null,
    confirmed_at timestamptz  not null,
    ended_at     timestamptz,
    end_reason   varchar(20) check (end_reason in ('RELEASED', 'AUTO_RELEASED', 'RELEASED_BY_LEAD'))
);
create index license_session_open_idx on license_session (license_id) where ended_at is null;

-- Someone blocked, waiting for a seat. ended_at is set when they get it or leave the line.
create table wait_entry (
    id         bigserial primary key,
    license_id bigint       not null references license (id),
    user_id    bigint       not null references app_user (id),
    pump       varchar(120) not null,
    stage      varchar(80)  not null,
    since      timestamptz  not null,
    ended_at   timestamptz,
    outcome    varchar(20) check (outcome in ('GOT_LICENSE', 'LEFT', 'REMOVED'))
);
create index wait_entry_open_idx on wait_entry (license_id, since) where ended_at is null;
create index wait_entry_since_idx on wait_entry (since);

-- The proof: every take, release and wait, append-only.
create table board_event (
    id               bigserial primary key,
    at               timestamptz  not null,
    type             varchar(20)  not null,
    user_id          bigint       not null references app_user (id),
    license_id       bigint       not null references license (id),
    pump             varchar(120),
    stage            varchar(80),
    duration_seconds bigint,
    actor_id         bigint references app_user (id)
);
create index board_event_at_idx on board_event (at);

-- Each uploaded planning workbook, kept as it was imported.
create table import_batch (
    id            bigserial primary key,
    file_name     varchar(255) not null,
    file_size     bigint       not null,
    sha256        char(64)     not null,
    sheet_name    varchar(120) not null,
    header_row    integer      not null,
    mapping       jsonb        not null,
    extra_headers jsonb        not null,
    issue_counts  jsonb        not null,
    row_count     integer      not null,
    uploaded_by   bigint       not null references app_user (id),
    uploaded_at   timestamptz  not null
);

create table study (
    id           bigserial primary key,
    import_id    bigint       not null references import_batch (id),
    row_number   integer      not null,
    ref          varchar(120) not null,
    pump         varchar(160),
    pump_id      varchar(40),
    label        varchar(255),
    category     varchar(120),
    engineer     varchar(160),
    licenses     jsonb        not null,
    license_text varchar(255),
    start_date   date,
    finish_date  date,
    due_date     date,
    effort_days  numeric(10, 4),
    effort_raw   varchar(60),
    status       varchar(120),
    issues       jsonb        not null,
    extras       jsonb        not null
);
create index study_import_idx on study (import_id);

-- Column matching remembered per workbook layout (same set of column names).
create table mapping_template (
    signature  text primary key,
    mapping    jsonb       not null,
    updated_at timestamptz not null default now()
);

-- Which import is the current planning data. One row only.
create table app_state (
    id               smallint primary key check (id = 1),
    active_import_id bigint references import_batch (id)
);
insert into app_state (id, active_import_id) values (1, null);

-- History tables cannot be edited or deleted, so reports can be trusted.
create function forbid_change() returns trigger language plpgsql as $$
begin
    raise exception 'Rows in % are append-only', tg_table_name;
end
$$;
create trigger board_event_append_only before update or delete on board_event
    for each row execute function forbid_change();
create trigger import_batch_append_only before update or delete on import_batch
    for each row execute function forbid_change();
create trigger study_append_only before update or delete on study
    for each row execute function forbid_change();
