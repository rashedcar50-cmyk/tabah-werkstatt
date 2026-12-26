-- A workshop for which every section was ticked gets the new one too. A real choice stays as the owner made it.
begin;
update public.workshop_features set features = array_append(features, 'tyres')
  where not 'tyres' = any (features) and features @> array['customers', 'vehicles', 'repairs', 'appointments', 'estimates', 'invoices',
    'purchases', 'important', 'inventory', 'employees', 'expenses', 'taxbook', 'journal', 'cashbook', 'reports', 'integrations', 'audit']::text[];
commit;
