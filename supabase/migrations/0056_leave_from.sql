-- First day the hours balance counts for an employee (owner 31.12.2026: a workday without a clock-in is deducted by itself).
-- Without it, an employee added or switched on in June would lose every day since January. Only adds one optional column.
begin;
alter table public.wp_employees add column if not exists leave_from date;
update public.wp_employees set leave_from = '2027-01-01' where leave_days is not null and leave_from is null;
commit;
