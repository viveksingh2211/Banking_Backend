const router = require("express").Router();
const { body, param } = require("express-validator");
const auth = require("../middleware/auth");
const requireRole = require("../middleware/role");
const validate = require("../middleware/validate");
const ctrl = require("../controllers/adminController");

router.use(auth, requireRole("ADMIN")); // JWT + admin role on every route

router.get("/customers", ctrl.listCustomers);
router.get(
  "/customers/:id",
  [param("id").isInt({ min: 1 }).withMessage("Invalid customer id")],
  validate,
  ctrl.getCustomer
);
router.get("/transactions", ctrl.listTransactions);
router.patch(
  "/customers/:id/status",
  [
    param("id").isInt({ min: 1 }).withMessage("Invalid customer id"),
    body("isActive").isBoolean().withMessage("isActive must be true or false"),
  ],
  validate,
  ctrl.setCustomerStatus
);

module.exports = router;
