// Map raw snake_case Supabase rows → the camelCase shape the API (and the
// React frontend) expect. Also the ONLY place user fields leave the server,
// so password_hash is structurally never included here.

const toUser = (r) =>
  r && {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    role: r.role,
    isActive: r.is_active,
    createdAt: r.created_at,
  };

const toAccount = (r) =>
  r && {
    id: r.id,
    userId: r.user_id,
    accountNumber: r.account_number,
    accountType: r.account_type,
    balance: r.balance,
    currency: r.currency,
    status: r.status,
    createdAt: r.created_at,
  };

const toBeneficiary = (r) =>
  r && {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    accountNumber: r.account_number,
    bankName: r.bank_name,
    ifsc: r.ifsc,
    nickname: r.nickname,
    createdAt: r.created_at,
  };

const toTransaction = (r) =>
  r && {
    id: r.id,
    fromAccountId: r.from_account_id,
    toAccountId: r.to_account_id,
    beneficiaryId: r.beneficiary_id,
    type: r.type,
    amount: r.amount,
    status: r.status,
    referenceNo: r.reference_no,
    description: r.description,
    balanceAfter: r.balance_after,
    createdAt: r.created_at,
  };

// Columns safe to select for a user (everything except password_hash).
const USER_PUBLIC_COLUMNS = "id, name, email, phone, role, is_active, created_at";

module.exports = {
  toUser,
  toAccount,
  toBeneficiary,
  toTransaction,
  USER_PUBLIC_COLUMNS,
};
