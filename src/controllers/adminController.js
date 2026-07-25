const { query } = require("../config/db");
const { ok, ApiError } = require("../utils/ApiResponse");
const { toUser, toAccount, toBeneficiary, toTransaction } = require("../utils/serializers");

// GET /api/admin/customers — all customers with their account
exports.listCustomers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const { rows } = await query(
      `select u.id, u.name, u.email, u.phone, u.role, u.is_active, u.created_at,
              a.id as a_id, a.user_id, a.account_number, a.account_type,
              a.balance, a.currency, a.status, a.created_at as a_created_at,
              count(*) over() as total_count
         from users u
         left join accounts a on a.user_id = u.id
        where u.role = 'CUSTOMER'
        order by u.created_at desc
        limit $1 offset $2`,
      [limit, offset]
    );

    const total = rows.length ? Number(rows[0].total_count) : 0;
    const customers = rows.map((r) => ({
      ...toUser(r),
      account: r.a_id
        ? toAccount({
            id: r.a_id,
            user_id: r.user_id,
            account_number: r.account_number,
            account_type: r.account_type,
            balance: r.balance,
            currency: r.currency,
            status: r.status,
            created_at: r.a_created_at,
          })
        : null,
    }));

    return ok(res, {
      customers,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/customers/:id — one customer, account + beneficiaries
exports.getCustomer = async (req, res, next) => {
  try {
    const userRes = await query(
      `select id, name, email, phone, role, is_active, created_at
         from users where id = $1 and role = 'CUSTOMER'`,
      [req.params.id]
    );
    if (userRes.rows.length === 0) throw new ApiError(404, "Customer not found");

    const accRes = await query("select * from accounts where user_id = $1", [req.params.id]);
    const benRes = await query(
      "select * from beneficiaries where user_id = $1 order by created_at desc",
      [req.params.id]
    );

    const customer = {
      ...toUser(userRes.rows[0]),
      account: toAccount(accRes.rows[0]),
      beneficiaries: benRes.rows.map(toBeneficiary),
    };
    return ok(res, { customer });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/transactions — platform-wide ledger, paginated
exports.listTransactions = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    const { type, status } = req.query;

    const conds = [];
    const vals = [];
    let i = 1;
    if (type) {
      conds.push(`t.type = $${i++}`);
      vals.push(type);
    }
    if (status) {
      conds.push(`t.status = $${i++}`);
      vals.push(status);
    }
    const where = conds.length ? `where ${conds.join(" and ")}` : "";

    const limitPos = i++;
    const offsetPos = i++;
    vals.push(limit, offset);

    const { rows } = await query(
      `select t.*,
              fa.account_number as from_account_number, fu.name as from_user_name, fu.email as from_user_email,
              ta.account_number as to_account_number,   tu.name as to_user_name,   tu.email as to_user_email,
              count(*) over() as total_count
         from transactions t
         join accounts fa on fa.id = t.from_account_id
         join users    fu on fu.id = fa.user_id
         left join accounts ta on ta.id = t.to_account_id
         left join users    tu on tu.id = ta.user_id
         ${where}
        order by t.created_at desc
        limit $${limitPos} offset $${offsetPos}`,
      vals
    );

    const total = rows.length ? Number(rows[0].total_count) : 0;
    const transactions = rows.map((r) => ({
      ...toTransaction(r),
      fromAccount: {
        id: r.from_account_id,
        accountNumber: r.from_account_number,
        user: { name: r.from_user_name, email: r.from_user_email },
      },
      toAccount: r.to_account_id
        ? {
            id: r.to_account_id,
            accountNumber: r.to_account_number,
            user: { name: r.to_user_name, email: r.to_user_email },
          }
        : null,
    }));

    return ok(res, {
      transactions,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/admin/customers/:id/status — activate / deactivate a customer
exports.setCustomerStatus = async (req, res, next) => {
  try {
    const { isActive } = req.body;

    // role filter means admins can't deactivate other admins; 0 rows → 404.
    const { rows } = await query(
      `update users set is_active = $1
        where id = $2 and role = 'CUSTOMER'
        returning id, name, email, phone, role, is_active, created_at`,
      [isActive, req.params.id]
    );
    if (rows.length === 0) throw new ApiError(404, "Customer not found");

    // Freeze/unfreeze the linked account so a deactivated user can't receive funds.
    await query("update accounts set status = $1 where user_id = $2", [
      isActive ? "ACTIVE" : "FROZEN",
      req.params.id,
    ]);

    return ok(
      res,
      { customer: toUser(rows[0]) },
      `Customer ${isActive ? "activated" : "deactivated"}`
    );
  } catch (err) {
    next(err);
  }
};
