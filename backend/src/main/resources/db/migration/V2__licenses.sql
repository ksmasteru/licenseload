-- The four licenses from the handed-over prototype. Seats are 1 each until confirmed.
insert into license (code, name, seats, calendar, reminder_hours, auto_release_hours, max_run_hours) values
    ('RES-01', 'CFX / BladeGen',             1, 'OFFICE', 4, 5, null),
    ('RES-02', 'SolidWorks Flow Simulation', 1, 'OFFICE', 4, 5, null),
    ('RES-03', 'Fluent desktop',             1, 'OFFICE', 4, 5, null),
    ('RES-04', 'Fluent HPC',                 1, 'ALWAYS', 4, 5, 36);
