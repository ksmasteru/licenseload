-- Valve and pump designs from the design follow-up tracker, and every change made to them.
-- The design row holds the current state for quick reading; design_event is the record that the
-- "where time goes" analysis is built from, and it cannot be edited.

create table design (
    id              bigserial primary key,
    code            varchar(40)  not null unique,
    category        varchar(10)  not null check (category in ('VALVE', 'PUMP', 'OTHER')),
    family          varchar(80),
    model           varchar(160) not null,
    series          varchar(80),
    lead_name       varchar(120),
    co_name         varchar(120),
    priority        varchar(20),
    planned_start   date,
    planned_finish  date,
    -- Planned START of each stage (confirmed with the team: the tracker's stage dates are start dates).
    plan_calc       date,
    plan_d3         date,
    plan_d2         date,
    plan_review     date,
    plan_mfg        date,
    actual_start    date,
    forecast_finish date,
    actual_finish   date,
    proto_planned   date,
    proto_actual    date,
    -- Stage progress 0..1. Null means the stage does not apply to this design.
    pct_calc        numeric(5, 4),
    pct_d3          numeric(5, 4),
    pct_d2          numeric(5, 4),
    pct_review      numeric(5, 4),
    pct_mfg         numeric(5, 4),
    pct_pm          numeric(5, 4),
    pct_rfq         numeric(5, 4),
    pct_proto       numeric(5, 4),
    block_reason    varchar(30),
    block_since     timestamptz,
    block_note      varchar(500),
    next_action     varchar(300),
    comment         varchar(1000),
    last_update     timestamptz,
    created_at      timestamptz  not null,
    archived        boolean      not null default false
);

create table design_event (
    id         bigserial primary key,
    design_id  bigint       not null references design (id),
    -- When it was recorded, and when it happened (earlier for imported history or "blocked since Monday").
    at         timestamptz  not null,
    effective  timestamptz  not null,
    type       varchar(20)  not null check (type in ('IMPORTED', 'CREATED', 'PROGRESS', 'STARTED', 'RELEASED', 'REOPENED',
                                                     'BLOCKED', 'UNBLOCKED', 'FORECAST', 'PLAN', 'NOTE')),
    stage      varchar(20),
    field      varchar(40),
    old_value  varchar(60),
    new_value  varchar(60),
    reason     varchar(30),
    note       varchar(1000),
    user_id    bigint       not null references app_user (id)
);
create index design_event_design_idx on design_event (design_id, effective, id);
create index design_event_effective_idx on design_event (effective);
create trigger design_event_append_only before update or delete on design_event
    for each row execute function forbid_change();

-- Status rules, from the tracker's Settings sheet. One row only.
create table design_settings (
    id                  smallint primary key check (id = 1),
    at_risk             numeric(4, 3) not null,
    delayed             numeric(4, 3) not null,
    slip_tolerance_days integer       not null,
    stale_days          integer       not null,
    weights             jsonb         not null,
    updated_at          timestamptz
);
insert into design_settings (id, at_risk, delayed, slip_tolerance_days, stale_days, weights)
values (1, 0.10, 0.25, 5, 14, '{"CALC": 0.1, "D3": 0.3, "D2": 0.3, "REVIEW": 0.2, "MFG": 0.1}');

-- Each uploaded tracker workbook, kept as it was imported.
create table design_import (
    id          bigserial primary key,
    file_name   varchar(255) not null,
    sha256      char(64)     not null,
    sheet_name  varchar(120) not null,
    created     integer      not null,
    updated     integer      not null,
    issues      jsonb        not null,
    uploaded_by bigint       not null references app_user (id),
    uploaded_at timestamptz  not null
);
create trigger design_import_append_only before update or delete on design_import
    for each row execute function forbid_change();
