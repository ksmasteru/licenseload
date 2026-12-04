-- How a person is written in the planning workbook ("A. OUZIZI"), to connect their account to their planned studies.
-- When empty, the display name is used.
alter table app_user add column planning_name varchar(160);
