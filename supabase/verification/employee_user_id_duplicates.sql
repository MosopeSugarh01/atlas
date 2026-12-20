-- Read-only check for duplicate non-null employees.user_id values.
--
-- Safe to paste into the Supabase SQL editor before applying
-- 20260105000000_phase2_employee_status_access.sql or
-- 20260107000000_employee_user_id_unique.sql. The unique-index migration
-- aborts while this query returns any row and does not delete or rewrite
-- employee rows. This file contains one SELECT. It does not INSERT, UPDATE,
-- DELETE, or change employment status.
-- Do not turn the result into a cleanup script from here. Review each row
-- first. auth_employee_access_blocked() blocks a user when ANY linked row in
-- that user's own organization is suspended or offboarded, even if another
-- linked row in the same organization is active. A second row in a different
-- organization does not block the first.
--
-- An empty result means no auth user is linked to more than one employee row.

SELECT e.user_id,
       count(*) AS linked_rows,
       count(*) FILTER (
         WHERE e.employment_status IN ('suspended', 'offboarded')
       ) AS blocked_rows,
       count(DISTINCT e.organization_id) AS organizations,
       array_agg(e.organization_id ORDER BY e.organization_id, e.employee_number) AS organization_ids,
       array_agg(e.employment_status ORDER BY e.organization_id, e.employee_number) AS statuses,
       array_agg(e.employee_number ORDER BY e.organization_id, e.employee_number) AS employee_numbers
FROM public.employees e
WHERE e.user_id IS NOT NULL
GROUP BY e.user_id
HAVING count(*) > 1
ORDER BY blocked_rows DESC, linked_rows DESC, e.user_id;
