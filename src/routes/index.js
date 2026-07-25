const router = require("express").Router();

router.use("/auth", require("./auth.routes"));
router.use("/users", require("./user.routes"));
router.use("/accounts", require("./account.routes"));
router.use("/beneficiaries", require("./beneficiary.routes"));
router.use("/transactions", require("./transaction.routes"));
router.use("/admin", require("./admin.routes"));

module.exports = router;
