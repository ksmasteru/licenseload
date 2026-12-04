-- In-app notifications: "Fluent desktop is free", "it is your turn", "still in use?", "X is blocked".
create table notification (
    id         bigserial primary key,
    user_id    bigint       not null references app_user (id),
    created_at timestamptz  not null,
    kind       varchar(30)  not null,
    title      varchar(200) not null,
    body       varchar(500),
    link       varchar(200),
    read_at    timestamptz
);
create index notification_user_idx on notification (user_id, created_at desc);

-- "Tell me when this license is free", for people who did not join the line.
create table license_watch (
    id         bigserial primary key,
    license_id bigint      not null references license (id),
    user_id    bigint      not null references app_user (id),
    created_at timestamptz not null,
    unique (license_id, user_id)
);

-- When the "still in use?" reminder was sent for a seat, so it is sent once.
alter table license_session add column reminded_at timestamptz;

-- Status changes on assigned studies (started, blocked with a reason, resumed, done).
-- Append-only: a task's current status is its latest row, and blocked time is measured from the rows.
create table task_event (
    id       bigserial primary key,
    task_key varchar(300) not null,
    ref      varchar(120) not null,
    pump     varchar(160),
    action   varchar(20)  not null check (action in ('START', 'BLOCK', 'RESUME', 'DONE', 'REOPEN')),
    reason   varchar(30) check (reason in ('LICENSE', 'INPUT_DATA', 'REVIEW', 'TEST_RESULTS', 'TECHNICAL', 'OTHER')),
    note     varchar(500),
    user_id  bigint       not null references app_user (id),
    at       timestamptz  not null
);
create index task_event_key_idx on task_event (task_key, at);
create trigger task_event_append_only before update or delete on task_event
    for each row execute function forbid_change();
