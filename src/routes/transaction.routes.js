const router = require("express").Router();
const { body, query } = require("express-validator");
const auth = require("../middleware/auth");
const validate = require("../middleware/validate");
const logRoute = require("../middleware/logRoute");
const ctrl = require("../controllers/transactionController");

router.use(auth);

router.post(
  "/transfer",
  logRoute("transfer"),
  [
    body("beneficiaryId").isInt({ min: 1 }).withMessage("Choose a beneficiary"),
    body("amount")
      .isFloat({ gt: 0 }).withMessage("Amount must be greater than 0")
      .custom((v) => Number(v) <= 1_000_000).withMessage("Amount exceeds the per-transfer limit")
      .custom((v) => /^\d+(\.\d{1,2})?$/.test(String(v))).withMessage("Amount can have at most 2 decimal places"),
    body("description").optional({ values: "falsy" }).trim().isLength({ max: 255 }).withMessage("Description too long"),
  ],
  validate,
  ctrl.transfer
);

router.get(
  "/",
  [
    query("page").optional().isInt({ min: 1 }),
    query("limit").optional().isInt({ min: 1, max: 50 }),
    query("type").optional().isIn(["TRANSFER", "DEPOSIT", "WITHDRAWAL"]),
    query("status").optional().isIn(["PENDING", "SUCCESS", "FAILED"]),
    query("from").optional().isISO8601().withMessage("from must be YYYY-MM-DD"),
    query("to").optional().isISO8601().withMessage("to must be YYYY-MM-DD"),
  ],
  validate,
  ctrl.list
);

module.exports = router;
