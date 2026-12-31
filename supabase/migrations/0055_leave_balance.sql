-- Leave and hours balance (owner 31.12.2026). Only adds two optional columns; nothing existing changes.
-- Leave / sick / closed / absent days are rows of wp_time_entries without a start time (kind = vacation, sick, closed, absent);
-- its existing rules apply: only the owner writes them, the accountant and the person concerned may read them.
begin;
alter table public.wp_employees add column if not exists leave_days numeric check (leave_days between 0 and 366);
alter table public.wp_employees add column if not exists day_hours  numeric check (day_hours > 0 and day_hours <= 24);
commit;
