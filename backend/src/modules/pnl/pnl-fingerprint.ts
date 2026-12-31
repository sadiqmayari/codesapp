/**
 * What a saved P&L figure depends on, read straight from the source tables.
 *
 * Product cost and payroll are the slow parts of the P&L, so they are saved for
 * a while. Each saved figure's key carries one of these fingerprints: when a
 * cost, a salary, an attendance day or a payroll run changes, the fingerprint
 * changes and only the figures that depend on it are worked out again. No
 * write-site has to remember to clear anything, whichever container wrote it.
 */
export interface Sql {
  sql: string;
  args: unknown[];
}

/** Order-independent checksum of the given columns over a group of rows. NULL and '' stay different. */
export function checksum(cols: string[]): string {
  return `CONCAT(COUNT(*), ':', COALESCE(SUM(CRC32(CONCAT_WS('|', ${cols.map((c) => `IFNULL(${c}, '~')`).join(', ')}))), 0))`;
}

/** One row with one text column `f`: the parts joined by '/'. */
function join(parts: Sql[]): Sql {
  return {
    sql: `SELECT CONCAT_WS('/', ${parts.map((p) => `(${p.sql})`).join(', ')}) f`,
    args: parts.flatMap((p) => p.args),
  };
}

/** Item + listing costs, and every logged cost change (a back-dated one re-costs past parcels). */
export function costFingerprint(companyId: number): Sql {
  return join([
    { sql: `SELECT ${checksum(['id', 'avg_cost'])} FROM inventory_items WHERE company_id = ?`, args: [companyId] },
    {
      sql: `SELECT ${checksum(['id', 'item_id', 'cost_price', 'shopify_unit_cost', 'price'])} FROM inventory_variants WHERE company_id = ?`,
      args: [companyId],
    },
    { sql: `SELECT CONCAT(COUNT(*), ':', COALESCE(MAX(id), 0)) FROM inventory_cost_history WHERE company_id = ?`, args: [companyId] },
  ]);
}

const USER_COLS = [
  'id', 'name', 'role', 'status', 'salary_amount', 'salary_allowances', 'salary_overtime_rate', 'joined_on', 'left_on', 'created_at',
  'attendance_tracked', 'attendance_work_start', 'attendance_work_end', 'attendance_grace_minutes', 'attendance_exempt_late',
  'attendance_never_late', 'attendance_cut_absence', 'attendance_required_minutes', 'attendance_weekly_off',
];

/** Everything one month's payroll is worked out from, except the orders behind commissions. */
export function payrollFingerprint(companyId: number, month: string, fromDay: string, toDay: string): Sql {
  return join([
    { sql: `SELECT ${checksum(['id', 'status', 'updated_at'])} FROM payroll_runs WHERE company_id = ? AND month = ?`, args: [companyId, month] },
    {
      // Not updated_at: the app-activity heartbeat touches it every few minutes.
      sql: `SELECT ${checksum(['user_id', 'work_date', 'status', 'check_in_at', 'check_out_at', 'is_late', 'checkout_source'])}
              FROM attendance_records WHERE company_id = ? AND work_date BETWEEN ? AND ?`,
      args: [companyId, fromDay, toDay],
    },
    { sql: `SELECT ${checksum(['id', 'user_id', 'kind', 'amount'])} FROM payroll_adjustments WHERE company_id = ? AND month = ?`, args: [companyId, month] },
    { sql: `SELECT ${checksum(['date'])} FROM attendance_holidays WHERE company_id = ? AND date BETWEEN ? AND ?`, args: [companyId, fromDay, toDay] },
    {
      sql: `SELECT ${checksum(['id', 'status', 'paid', 'from_date', 'to_date'])} FROM attendance_leave_requests
             WHERE company_id = ? AND from_date <= ? AND to_date >= ?`,
      args: [companyId, toDay, fromDay],
    },
    { sql: `SELECT ${checksum(['id', 'active', 'updated_at'])} FROM commission_plans WHERE company_id = ?`, args: [companyId] },
    { sql: `SELECT ${checksum(USER_COLS)} FROM users WHERE company_id = ?`, args: [companyId] },
    {
      sql: `SELECT ${checksum(['timezone', 'work_start_time', 'work_end_time', 'attendance_grace_minutes', 'attendance_payroll_policy', 'attendance_weekly_off'])}
              FROM companies WHERE id = ?`,
      args: [companyId],
    },
  ]);
}
