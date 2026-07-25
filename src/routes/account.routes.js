const router = require("express").Router();
const { param } = require("express-validator");
const auth = require("../middleware/auth");
const validate = require("../middleware/validate");
const ctrl = require("../controllers/accountController");

router.use(auth);

router.get("/", ctrl.list);
router.get(
  "/:id/balance",
  [param("id").isInt({ min: 1 }).withMessage("Invalid account id")],
  validate,
  ctrl.balance
);

module.exports = router;
